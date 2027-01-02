import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { SpeechVoiceAndSpeedControls } from './SpeechVoiceAndSpeedControls';

const makeVoice = (name: string, lang: string, voiceURI: string): SpeechSynthesisVoice =>
  ({
    name,
    lang,
    voiceURI,
    default: false,
    localService: true,
  }) as SpeechSynthesisVoice;

describe('SpeechVoiceAndSpeedControls', () => {
  it('renders categorized voice optgroups and updates selected voice and playback speed', () => {
    const naturalVoice = makeVoice('Microsoft Aria Online (Natural)', 'en-US', 'aria-uri');
    const standardVoice = makeVoice('Daniel', 'en-GB', 'daniel-uri');
    const onVoiceChange = vi.fn();
    const onRateChange = vi.fn();

    render(
      <SpeechVoiceAndSpeedControls
        theme="light"
        rate={1}
        availableVoices={[naturalVoice, standardVoice]}
        naturalVoices={[naturalVoice]}
        standardVoices={[standardVoice]}
        selectedVoice={naturalVoice}
        onVoiceChange={onVoiceChange}
        onRateChange={onRateChange}
      />
    );

    const voiceSelect = screen.getByRole('combobox', { name: 'Narrator voice' });
    expect(voiceSelect).toHaveValue('aria-uri');
    fireEvent.change(voiceSelect, { target: { value: 'daniel-uri' } });
    expect(onVoiceChange).toHaveBeenCalledWith('daniel-uri');

    const rateBtn = screen.getByRole('button', { name: 'Speech rate: 1x' });
    expect(rateBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(rateBtn);
    expect(rateBtn).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('menuitemradio', { name: '1.5x' }));
    expect(onRateChange).toHaveBeenCalledWith(1.5);
    expect(rateBtn).toHaveAttribute('aria-expanded', 'false');
  });

  it('falls back to ungrouped options when voice groups are empty and hides select when no voices exist', () => {
    const fallbackVoice = makeVoice('Generic Narrator', 'fr-FR', 'fr-uri');

    const { rerender } = render(
      <SpeechVoiceAndSpeedControls
        theme="sepia"
        rate={1.25}
        availableVoices={[fallbackVoice]}
        naturalVoices={[]}
        standardVoices={[]}
        selectedVoice={null}
        onVoiceChange={vi.fn()}
        onRateChange={vi.fn()}
      />
    );

    expect(screen.getByRole('combobox', { name: 'Narrator voice' })).toBeInTheDocument();

    rerender(
      <SpeechVoiceAndSpeedControls
        theme="dark"
        rate={1.25}
        availableVoices={[]}
        naturalVoices={[]}
        standardVoices={[]}
        selectedVoice={null}
        onVoiceChange={vi.fn()}
        onRateChange={vi.fn()}
      />
    );

    expect(screen.queryByRole('combobox', { name: 'Narrator voice' })).not.toBeInTheDocument();

    rerender(
      <SpeechVoiceAndSpeedControls
        theme="dark"
        rate={1.25}
        availableVoices={[fallbackVoice]}
        naturalVoices={[]}
        standardVoices={[]}
        selectedVoice={null}
        onVoiceChange={vi.fn()}
        onRateChange={vi.fn()}
      />
    );

    const rateBtn = screen.getByRole('button', { name: 'Speech rate: 1.25x' });
    fireEvent.click(rateBtn);
    expect(rateBtn).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(rateBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(rateBtn);
    expect(rateBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerDown(document.body);
    expect(rateBtn).toHaveAttribute('aria-expanded', 'false');
  });

  it('supports ArrowDown open and Arrow/Home/End roving keyboard navigation inside playback speed menu', () => {
    render(
      <SpeechVoiceAndSpeedControls
        theme="light"
        rate={1}
        availableVoices={[]}
        naturalVoices={[]}
        standardVoices={[]}
        selectedVoice={null}
        onVoiceChange={vi.fn()}
        onRateChange={vi.fn()}
      />
    );

    const rateBtn = screen.getByRole('button', { name: 'Speech rate: 1x' });
    fireEvent.keyDown(rateBtn, { key: 'ArrowDown' });
    expect(rateBtn).toHaveAttribute('aria-expanded', 'true');

    const menu = screen.getByRole('menu', { name: 'Playback speed' });
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
    expect(items.length).toBeGreaterThanOrEqual(3);

    items[0].focus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[items.length - 1]);
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'Tab' });
    expect(document.activeElement).toBe(items[0]);
  });
});
