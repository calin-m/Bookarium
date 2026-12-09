/**
 * @module scripts/lib/mermaid-validator
 * @scope Markdown Mermaid diagram syntax, subgraph hierarchy, cycle, HTML-tag label, edge-chain tokenization, and orphan-node static validator extracted from `scripts/lib/ast-parser.js`.
 * @invariant Validate flowchart and sequence diagrams purely via linear quote-aware tokenization (`splitMermaidEdgeChainSegments`) and structural stack/cycle traversal (`validateMermaidDiagramsInMarkdown`), rejecting reserved node IDs (`MERMAID_RESERVED_NODE_IDS`), unclosed blocks, HTML tags under `htmlLabels:true`, unbalanced quotes, parent/compound subgraph cycles, undeclared endpoints, and disconnected orphan nodes without regex backtracking.
 * @rationale Isolating the self-contained 450-line Mermaid structural validator into a zero-dependency leaf helper shrinks `ast-parser.js` while keeping Pass 5 diagram validation fast and independently testable.
 * @adr ADR-078, ADR-081
 */

const { compareCodepoint } = require('./cli-common');

const MERMAID_RESERVED_NODE_IDS = new Set([
  'end',
  'subgraph',
  'graph',
  'flowchart',
  'direction',
  'classDef',
  'class',
  'style',
  'linkStyle',
  'click',
  'call',
  'default',
]);

/**
 * Validates fenced ```mermaid diagrams in Markdown for render-breaking syntax,
 * HTML-tag swallowing hazards, parent/compound subgraph cycles, undeclared nodes/actors,
 * and strictly disconnected orphan nodes.
 */
function validateMermaidDiagramsInMarkdown(markdownText, relPath = 'markdown') {
  const violations = [];
  if (typeof markdownText !== 'string' || markdownText.length === 0) {
    return violations;
  }

  const lines = markdownText.split(/\r?\n/);
  let inBlock = false;
  let blockStart = 0;
  let blockLines = [];
  let blockIdx = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!inBlock && /^```mermaid\s*$/.test(line)) {
      inBlock = true;
      blockStart = i + 1;
      blockLines = [];
      blockIdx++;
      continue;
    }
    if (inBlock && /^```\s*$/.test(line)) {
      inBlock = false;
      inspectMermaidBlock(relPath, blockIdx, blockStart, blockLines, violations);
      continue;
    }
    if (inBlock) {
      blockLines.push({ lineNo: i + 1, text: line });
    }
  }

  if (inBlock) {
    violations.push(`${relPath}:${blockStart} Unclosed \`\`\`mermaid code fence.`);
  }

  return violations;
}

function inspectMermaidLabelText(relPath, blockIdx, lineNo, context, rawText, violations) {
  if (!rawText) return;
  const htmlTags = rawText.match(/<[a-zA-Z][a-zA-Z0-9:_-]*>/g);
  if (htmlTags) {
    violations.push(
      `${relPath}:${lineNo} (Diagram #${blockIdx}) HTML-like tag ${htmlTags.join(', ')} in ${context} will be stripped under htmlLabels:true (escape with &lt;...&gt; or use {name}/*.ext).`
    );
  }
  if (/<>/.test(rawText)) {
    violations.push(
      `${relPath}:${lineNo} (Diagram #${blockIdx}) Empty "<>" operator in ${context} under htmlLabels:true (use "!=" or "≠").`
    );
  }
  const quoteCount = (rawText.match(/"/g) || []).length;
  if (quoteCount % 2 !== 0) {
    violations.push(
      `${relPath}:${lineNo} (Diagram #${blockIdx}) Unbalanced double quotes in ${context}.`
    );
  }
}

const MERMAID_FLOW_ARROWS = ['<-->', '<-.->', '-->', '-.->', '==>'];

/**
 * Splits a Mermaid flowchart edge chain (e.g. `A --> B -.->|"note"| C`) on unquoted
 * arrow operators via linear string scanning so no regex mimics HTML comment delimiters.
 */
function splitMermaidEdgeChainSegments(line) {
  const segments = [];
  let segStart = 0;
  let inQuotes = false;
  let arrowCount = 0;
  let i = 0;

  while (i < line.length) {
    const ch = line[i];
    if (ch === '\\' && inQuotes && i + 1 < line.length) {
      i += 2;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      i++;
      continue;
    }
    if (inQuotes) {
      i++;
      continue;
    }

    const matchedArrow = MERMAID_FLOW_ARROWS.find((op) => line.startsWith(op, i));
    if (!matchedArrow) {
      i++;
      continue;
    }

    arrowCount++;
    segments.push(line.slice(segStart, i).trim());
    i += matchedArrow.length;

    if (line[i] === '|') {
      i++;
      let labelInQuotes = false;
      while (i < line.length) {
        const lch = line[i];
        if (lch === '\\' && labelInQuotes && i + 1 < line.length) {
          i += 2;
          continue;
        }
        if (lch === '"') {
          labelInQuotes = !labelInQuotes;
        } else if (lch === '|' && !labelInQuotes) {
          i++;
          break;
        }
        i++;
      }
    }

    segStart = i;
  }

  if (arrowCount === 0) {
    return null;
  }
  segments.push(line.slice(segStart).trim());
  return segments;
}

function inspectMermaidBlock(relPath, blockIdx, startLine, rows, violations) {
  const firstNonEmpty = rows.find((r) => r.text.trim() && !r.text.trim().startsWith('%%'));
  if (!firstNonEmpty) {
    violations.push(`${relPath}:${startLine} (Diagram #${blockIdx}) Empty Mermaid diagram block.`);
    return;
  }

  const header = firstNonEmpty.text.trim();
  const isFlow = /^(?:flowchart|graph)\s+(?:TD|TB|BT|RL|LR)\s*$/.test(header);
  const isSeq = /^sequenceDiagram\s*$/.test(header);
  const isOtherValid = /^(?:stateDiagram(?:-v2)?|classDiagram|erDiagram|xychart-beta)\s*$/.test(header);

  if (!isFlow && !isSeq && !isOtherValid) {
    violations.push(
      `${relPath}:${firstNonEmpty.lineNo} (Diagram #${blockIdx}) Invalid Mermaid diagram header "${header}".`
    );
    return;
  }

  if (isFlow) {
    const sgStack = [];
    const subgraphs = new Map();
    const nodes = new Map();
    const edges = [];

    for (const { lineNo, text } of rows) {
      if (lineNo === firstNonEmpty.lineNo) continue;
      const t = text.trim();
      if (!t || t.startsWith('%%')) continue;

      const sgMatch = t.match(/^subgraph\s+([A-Za-z0-9_]+)(?:\s+\[(.*)\])?\s*$/);
      if (sgMatch) {
        const sgId = sgMatch[1];
        if (MERMAID_RESERVED_NODE_IDS.has(sgId)) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Reserved Mermaid keyword "${sgId}" used as subgraph ID.`);
        }
        if (subgraphs.has(sgId) || nodes.has(sgId)) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Duplicate Mermaid identifier "${sgId}".`);
        }
        subgraphs.set(sgId, { parent: sgStack.length ? sgStack[sgStack.length - 1] : null, lineNo });
        sgStack.push(sgId);
        if (sgMatch[2]) {
          inspectMermaidLabelText(relPath, blockIdx, lineNo, `subgraph "${sgId}"`, sgMatch[2], violations);
        }
        continue;
      }

      if (/^end$/.test(t)) {
        if (!sgStack.length) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Unexpected "end" outside any subgraph.`);
        } else {
          sgStack.pop();
        }
        continue;
      }

      if (/^(?:direction|classDef|class|style|linkStyle|click)\s/.test(t)) continue;

      const edgeMatch = t.match(
        /^([A-Za-z0-9_]+)\s*(<-->|-->|<-\.->|-\.->|==>|---|-\.-)(?:\|([^|]*)\|)?\s*([A-Za-z0-9_]+)\s*$/
      );
      if (edgeMatch) {
        const [, from, arrow, edgeLabel, to] = edgeMatch;
        edges.push({ lineNo, from, arrow, to });
        if (edgeLabel !== undefined) {
          const trimmedLbl = edgeLabel.trim();
          const isQuoted = trimmedLbl.startsWith('"') && trimmedLbl.endsWith('"');
          if (!isQuoted && /[()[\]{}<>]/.test(trimmedLbl)) {
            violations.push(
              `${relPath}:${lineNo} (Diagram #${blockIdx}) Unquoted Mermaid edge label |${trimmedLbl}| contains parentheses/brackets/angle-brackets; wrap in |"..."| quotes.`
            );
          }
          inspectMermaidLabelText(relPath, blockIdx, lineNo, `edge ${from} ${arrow} ${to}`, trimmedLbl, violations);
        }
        continue;
      }

      const parts = splitMermaidEdgeChainSegments(t);
      if (parts) {
        const ids = [];
        for (const p of parts) {
          const nm = p.trim().match(/^([A-Za-z0-9_]+)(.*)$/);
          if (nm) {
            ids.push(nm[1]);
            if (MERMAID_RESERVED_NODE_IDS.has(nm[1])) {
              violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Reserved Mermaid keyword "${nm[1]}" used as node ID.`);
            }
            if (nm[2] && !nodes.has(nm[1])) {
              nodes.set(nm[1], { subgraph: sgStack.length ? sgStack[sgStack.length - 1] : null, lineNo });
              inspectMermaidLabelText(relPath, blockIdx, lineNo, `node "${nm[1]}"`, nm[2], violations);
            }
          }
        }
        for (let k = 0; k < ids.length - 1; k++) {
          edges.push({ lineNo, from: ids[k], arrow: '-->', to: ids[k + 1] });
        }
        continue;
      }

      const nodeMatch = t.match(/^([A-Za-z0-9_]+)\s*(\[.*|\(.*|\{.*)$/);
      if (nodeMatch) {
        const id = nodeMatch[1];
        const rawLabel = nodeMatch[2];
        if (MERMAID_RESERVED_NODE_IDS.has(id)) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Reserved Mermaid keyword "${id}" used as node ID.`);
        }
        if (subgraphs.has(id)) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Node ID "${id}" collides with subgraph ID.`);
        }
        if (nodes.has(id)) {
          violations.push(
            `${relPath}:${lineNo} (Diagram #${blockIdx}) Duplicate node declaration "${id}" (previously at L${nodes.get(id).lineNo}).`
          );
        }
        nodes.set(id, { subgraph: sgStack.length ? sgStack[sgStack.length - 1] : null, lineNo });
        inspectMermaidLabelText(relPath, blockIdx, lineNo, `node "${id}"`, rawLabel, violations);
        continue;
      }

      violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Unrecognized Mermaid flowchart line: "${t}".`);
    }

    if (sgStack.length) {
      violations.push(`${relPath}:${startLine} (Diagram #${blockIdx}) Unclosed subgraph(s): ${sgStack.join(', ')}.`);
    }

    const isDescendantOf = (entityId, targetSg) => {
      let cur = nodes.has(entityId)
        ? nodes.get(entityId).subgraph
        : subgraphs.has(entityId)
          ? subgraphs.get(entityId).parent
          : null;
      while (cur) {
        if (cur === targetSg) return true;
        cur = subgraphs.has(cur) ? subgraphs.get(cur).parent : null;
      }
      return false;
    };

    const getContainingChain = (entityId) => {
      const chain = [];
      let cur = subgraphs.has(entityId)
        ? entityId
        : nodes.has(entityId)
          ? nodes.get(entityId).subgraph
          : null;
      while (cur) {
        chain.push(cur);
        cur = subgraphs.has(cur) ? subgraphs.get(cur).parent : null;
      }
      return chain;
    };

    const directlyConnected = new Set();
    const sgEdgePairs = new Set();

    for (const e of edges) {
      directlyConnected.add(e.from);
      directlyConnected.add(e.to);

      if (!nodes.has(e.from) && !subgraphs.has(e.from)) {
        violations.push(`${relPath}:${e.lineNo} (Diagram #${blockIdx}) Undeclared edge source "${e.from}".`);
      }
      if (!nodes.has(e.to) && !subgraphs.has(e.to)) {
        violations.push(`${relPath}:${e.lineNo} (Diagram #${blockIdx}) Undeclared edge target "${e.to}".`);
      }

      if (subgraphs.has(e.to) && isDescendantOf(e.from, e.to)) {
        violations.push(
          `${relPath}:${e.lineNo} (Diagram #${blockIdx}) Fatal parent-child subgraph cycle: "${e.from}" is nested inside "${e.to}" (${e.from} ${e.arrow} ${e.to}).`
        );
      } else if (subgraphs.has(e.from) && isDescendantOf(e.to, e.from)) {
        violations.push(
          `${relPath}:${e.lineNo} (Diagram #${blockIdx}) Fatal parent-child subgraph cycle: "${e.to}" is nested inside "${e.from}" (${e.from} ${e.arrow} ${e.to}).`
        );
      } else if (e.from === e.to && subgraphs.has(e.from)) {
        violations.push(
          `${relPath}:${e.lineNo} (Diagram #${blockIdx}) Subgraph self-loop "${e.from} ${e.arrow} ${e.to}".`
        );
      }

      if (subgraphs.has(e.from) || subgraphs.has(e.to)) {
        const fromChain = getContainingChain(e.from);
        const toChain = getContainingChain(e.to);
        for (const a of fromChain) {
          for (const b of toChain) {
            if (a !== b && !isDescendantOf(a, b) && !isDescendantOf(b, a)) {
              sgEdgePairs.add(`${a}->${b}`);
              if (e.arrow === '<-->' || e.arrow === '<-.->') {
                sgEdgePairs.add(`${b}->${a}`);
              }
            }
          }
        }
      }
    }

    // Also record child-to-child inter-subgraph edges to catch opposing compound subgraph cycles
    for (const e of edges) {
      if (!subgraphs.has(e.from) && !subgraphs.has(e.to)) {
        const fromChain = getContainingChain(e.from);
        const toChain = getContainingChain(e.to);
        for (const a of fromChain) {
          for (const b of toChain) {
            if (a !== b && !isDescendantOf(a, b) && !isDescendantOf(b, a)) {
              if (sgEdgePairs.has(`${b}->${a}`)) {
                const [pairA, pairB] = [a, b].sort(compareCodepoint);
                violations.push(
                  `${relPath}:${e.lineNo} (Diagram #${blockIdx}) Compound subgraph cycle between "${pairA}" and "${pairB}" (mix of subgraph-level and child-level opposing edges).`
                );
              }
            }
          }
        }
      } else {
        const fromChain = getContainingChain(e.from);
        const toChain = getContainingChain(e.to);
        for (const a of fromChain) {
          for (const b of toChain) {
            if (a !== b && sgEdgePairs.has(`${a}->${b}`) && sgEdgePairs.has(`${b}->${a}`)) {
              const [pairA, pairB] = [a, b].sort(compareCodepoint);
              violations.push(
                `${relPath}:${e.lineNo} (Diagram #${blockIdx}) Bidirectional subgraph-level compound cycle between "${pairA}" and "${pairB}".`
              );
            }
          }
        }
      }
    }

    const hasConnectedSubgraph = (sgId) => {
      let cur = sgId;
      while (cur) {
        if (directlyConnected.has(cur)) return true;
        cur = subgraphs.has(cur) ? subgraphs.get(cur).parent : null;
      }
      return false;
    };

    for (const [id, info] of nodes.entries()) {
      if (!directlyConnected.has(id) && !hasConnectedSubgraph(info.subgraph)) {
        violations.push(
          `${relPath}:${info.lineNo} (Diagram #${blockIdx}) Disconnected orphan node "${id}" with 0 edges and no connected parent subgraph.`
        );
      }
    }
  } else if (isSeq) {
    const actors = new Set();
    let altDepth = 0;
    for (const { lineNo, text } of rows) {
      if (lineNo === firstNonEmpty.lineNo) continue;
      const t = text.trim();
      if (!t || t.startsWith('%%') || t === 'autonumber') continue;

      const pm = t.match(/^(?:actor|participant)\s+([A-Za-z0-9_]+)(?:\s+as\s+(.*))?$/);
      if (pm) {
        if (actors.has(pm[1])) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Duplicate sequence participant "${pm[1]}".`);
        }
        actors.add(pm[1]);
        if (pm[2]) {
          inspectMermaidLabelText(relPath, blockIdx, lineNo, `participant "${pm[1]}"`, pm[2], violations);
        }
        continue;
      }

      if (/^(?:alt|opt|loop|par|critical|break)\b/.test(t)) {
        altDepth++;
        continue;
      }
      if (/^(?:else|and)\b/.test(t)) {
        if (altDepth === 0) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Unexpected "${t}" outside alt/opt/par block.`);
        }
        continue;
      }
      if (/^end$/.test(t)) {
        if (altDepth === 0) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Extra "end" in sequenceDiagram.`);
        } else {
          altDepth--;
        }
        continue;
      }

      const mm = t.match(/^([A-Za-z0-9_]+)\s*-+>{1,2}[+-]?\s*([A-Za-z0-9_]+)\s*:\s*(.*)$/);
      if (mm) {
        if (!actors.has(mm[1])) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Undeclared sequence actor "${mm[1]}".`);
        }
        if (!actors.has(mm[2])) {
          violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Undeclared sequence actor "${mm[2]}".`);
        }
        inspectMermaidLabelText(relPath, blockIdx, lineNo, `sequence message ${mm[1]}->${mm[2]}`, mm[3], violations);
        continue;
      }

      violations.push(`${relPath}:${lineNo} (Diagram #${blockIdx}) Unrecognized sequenceDiagram line: "${t}".`);
    }

    if (altDepth !== 0) {
      violations.push(`${relPath}:${startLine} (Diagram #${blockIdx}) Unclosed sequenceDiagram alt/opt block.`);
    }
  }
}

module.exports = {
  MERMAID_RESERVED_NODE_IDS,
  validateMermaidDiagramsInMarkdown,
  splitMermaidEdgeChainSegments,
};
