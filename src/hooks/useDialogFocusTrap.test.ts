import React, { useRef } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { useDialogFocusTrap, getTabbableElementsInContainer } from './useDialogFocusTrap';

interface HarnessProps {
  isOpen: boolean;
  onClose: () => void;
  autoFocus?: boolean;
  withButtons?: boolean;
}

function FocusTrapHarness({
  isOpen,
  onClose,
  autoFocus = true,
  withButtons = true,
}: HarnessProps): React.ReactElement | null {
  const containerRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap({
    isOpen,
    containerRef,
    onClose,
    autoFocus,
  });

  if (!isOpen) return null;

  return React.createElement(
    'div',
    { ref: containerRef, role: 'dialog', 'aria-modal': 'true' },
    withButtons
      ? [
          React.createElement('button', { key: 'disabled', type: 'button', disabled: true }, 'Disabled'),
          React.createElement(
            'button',
            { key: 'hidden', type: 'button', 'aria-hidden': 'true' },
            'Aria Hidden'
          ),
          React.createElement('button', { key: 'first', type: 'button' }, 'First Action'),
          React.createElement('button', { key: 'last', type: 'button' }, 'Last Action'),
        ]
      : React.createElement('p', null, 'No interactive controls')
  );
}

describe('useDialogFocusTrap', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('auto-focuses the first enabled visible tabbable element, handles Escape, wraps Tab/Shift+Tab, and restores prior focus on close', () => {
    vi.useFakeTimers();

    const trigger = document.createElement('button');
    trigger.textContent = 'Open Overlay';
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const onClose = vi.fn();
    const { rerender } = render(
      React.createElement(FocusTrapHarness, { isOpen: true, onClose })
    );

    act(() => {
      vi.runAllTimers();
    });

    const firstBtn = screen.getByRole('button', { name: 'First Action' });
    const lastBtn = screen.getByRole('button', { name: 'Last Action' });
    expect(document.activeElement).toBe(firstBtn);

    // Shift+Tab from first tabbable wraps to last tabbable
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(lastBtn);

    // Tab from last tabbable wraps back to first tabbable
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(firstBtn);

    // Stable ref invokes latest onClose callback on Escape
    const nextOnClose = vi.fn();
    rerender(React.createElement(FocusTrapHarness, { isOpen: true, onClose: nextOnClose }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(nextOnClose).toHaveBeenCalledTimes(1);

    // Closing restores focus to previous active element
    rerender(React.createElement(FocusTrapHarness, { isOpen: false, onClose: nextOnClose }));
    expect(document.activeElement).toBe(trigger);
    document.body.removeChild(trigger);
  });

  it('skips initial focus jump when autoFocus is false while still containing Tab and Shift+Tab inside the dialog', () => {
    vi.useFakeTimers();

    const trigger = document.createElement('button');
    trigger.textContent = 'Open Drawer';
    document.body.appendChild(trigger);
    trigger.focus();

    render(
      React.createElement(FocusTrapHarness, {
        isOpen: true,
        onClose: vi.fn(),
        autoFocus: false,
      })
    );

    act(() => {
      vi.runAllTimers();
    });

    const firstBtn = screen.getByRole('button', { name: 'First Action' });
    const lastBtn = screen.getByRole('button', { name: 'Last Action' });

    // Focus stays on trigger until user presses Tab
    expect(document.activeElement).toBe(trigger);

    // Pressing Tab when focus is outside container traps onto first tabbable element
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(firstBtn);

    // Pressing Shift+Tab wraps onto last tabbable element
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(lastBtn);

    document.body.removeChild(trigger);
  });

  it('prevents Tab navigation when the container has zero tabbable descendants', () => {
    const onClose = vi.fn();
    render(
      React.createElement(FocusTrapHarness, {
        isOpen: true,
        onClose,
        withButtons: false,
      })
    );

    const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    window.dispatchEvent(tabEvent);
    expect(tabEvent.defaultPrevented).toBe(true);
  });

  it('excludes tabbable elements nested inside [inert], [aria-hidden="true"], [hidden], or display:none/visibility:hidden ancestors', () => {
    const container = document.createElement('div');
    const inertWrapper = document.createElement('div');
    inertWrapper.setAttribute('inert', '');
    const inertBtn = document.createElement('button');
    inertBtn.textContent = 'Inert Action';
    inertWrapper.appendChild(inertBtn);

    const hiddenWrapper = document.createElement('div');
    hiddenWrapper.setAttribute('aria-hidden', 'true');
    const hiddenBtn = document.createElement('button');
    hiddenBtn.textContent = 'Hidden Action';
    hiddenWrapper.appendChild(hiddenBtn);

    const displayNoneWrapper = document.createElement('div');
    displayNoneWrapper.style.display = 'none';
    const displayNoneBtn = document.createElement('button');
    displayNoneBtn.textContent = 'Display None Action';
    displayNoneWrapper.appendChild(displayNoneBtn);

    const visibilityHiddenBtn = document.createElement('button');
    visibilityHiddenBtn.style.visibility = 'hidden';
    visibilityHiddenBtn.textContent = 'Visibility Hidden Action';

    const attrHiddenBtn = document.createElement('button');
    attrHiddenBtn.hidden = true;
    attrHiddenBtn.textContent = 'Attr Hidden Action';

    const activeBtn = document.createElement('button');
    activeBtn.textContent = 'Active Action';

    container.appendChild(inertWrapper);
    container.appendChild(hiddenWrapper);
    container.appendChild(displayNoneWrapper);
    container.appendChild(visibilityHiddenBtn);
    container.appendChild(attrHiddenBtn);
    container.appendChild(activeBtn);
    document.body.appendChild(container);

    expect(getTabbableElementsInContainer(container)).toEqual([activeBtn]);
    document.body.removeChild(container);
  });

  it('enforces topmost-dialog stack isolation, prevents Escape default, locks html scroll, supports container autoFocus, and restores inertBackground before returning focus', () => {
    vi.useFakeTimers();

    const siblingApp = document.createElement('div');
    siblingApp.id = 'app-root-sibling';
    const trigger = document.createElement('button');
    trigger.textContent = 'Launch';
    siblingApp.appendChild(trigger);
    document.body.appendChild(siblingApp);
    trigger.focus();

    const toastEl = document.createElement('div');
    toastEl.setAttribute('role', 'alert');
    toastEl.textContent = 'Live Toast';
    document.body.appendChild(toastEl);

    const outerClose = vi.fn();
    const innerClose = vi.fn();

    function NestedHarness({ showInner }: { showInner: boolean }) {
      const outerRef = useRef<HTMLDivElement>(null);
      const innerRef = useRef<HTMLDivElement>(null);
      useDialogFocusTrap({
        isOpen: true,
        containerRef: outerRef,
        onClose: outerClose,
        autoFocus: 'container',
        inertBackground: true,
      });
      useDialogFocusTrap({
        isOpen: showInner,
        containerRef: innerRef,
        onClose: innerClose,
        autoFocus: true,
      });
      return React.createElement(
        'div',
        null,
        React.createElement(
          'div',
          { ref: outerRef, tabIndex: -1, 'data-testid': 'outer-dialog', role: 'dialog' },
          React.createElement('button', { type: 'button' }, 'Outer Btn')
        ),
        showInner
          ? React.createElement(
              'div',
              { ref: innerRef, 'data-testid': 'inner-dialog', role: 'dialog' },
              React.createElement('button', { type: 'button' }, 'Inner Btn')
            )
          : null
      );
    }

    const { rerender, unmount } = render(React.createElement(NestedHarness, { showInner: false }));
    act(() => {
      vi.runAllTimers();
    });

    expect(document.activeElement).toBe(screen.getByTestId('outer-dialog'));
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(siblingApp.hasAttribute('inert')).toBe(true);
    expect(toastEl.hasAttribute('inert')).toBe(false);

    rerender(React.createElement(NestedHarness, { showInner: true }));
    act(() => {
      vi.runAllTimers();
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Inner Btn' }));

    const escEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    window.dispatchEvent(escEvent);
    expect(escEvent.defaultPrevented).toBe(true);
    expect(innerClose).toHaveBeenCalledTimes(1);
    expect(outerClose).not.toHaveBeenCalled();

    rerender(React.createElement(NestedHarness, { showInner: false }));
    expect(document.documentElement.style.overflow).toBe('hidden');

    unmount();
    expect(document.documentElement.style.overflow).toBe('');
    expect(siblingApp.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(trigger);

    document.body.removeChild(siblingApp);
    document.body.removeChild(toastEl);
  });

  it('preserves pre-existing inert attribute and skips status/tooltip siblings when restoring background', () => {
    const preInert = document.createElement('div');
    preInert.setAttribute('inert', '');
    document.body.appendChild(preInert);

    const statusNode = document.createElement('div');
    statusNode.setAttribute('role', 'status');
    document.body.appendChild(statusNode);

    const tooltipNode = document.createElement('div');
    tooltipNode.setAttribute('data-cursor-tooltip', '');
    document.body.appendChild(tooltipNode);

    function Harness() {
      const ref = useRef<HTMLDivElement>(null);
      useDialogFocusTrap({
        isOpen: true,
        containerRef: ref,
        onClose: vi.fn(),
        inertBackground: true,
      });
      return React.createElement(
        'div',
        { ref, role: 'dialog', tabIndex: -1 },
        React.createElement('button', { type: 'button' }, 'Ok')
      );
    }

    const { unmount } = render(React.createElement(Harness));
    expect(preInert.hasAttribute('inert')).toBe(true);
    expect(statusNode.hasAttribute('inert')).toBe(false);
    expect(tooltipNode.hasAttribute('inert')).toBe(false);

    unmount();
    expect(preInert.hasAttribute('inert')).toBe(true);

    document.body.removeChild(preInert);
    document.body.removeChild(statusNode);
    document.body.removeChild(tooltipNode);
  });
});
