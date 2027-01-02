import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { AccoladeCelebrationModal } from './AccoladeCelebrationModal';
import { ACCOLADES_CATALOG } from '@/config/accolades-config';
import { useAccoladesStore } from '@/stores/useAccoladesStore';

describe('AccoladeCelebrationModal', () => {
  const sampleAccolade = ACCOLADES_CATALOG[0]; // Seven-Day Sage

  beforeEach(() => {
    vi.clearAllMocks();
    useAccoladesStore.setState({
      activeCelebration: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing when activeAccolade is null', () => {
    const { container } = render(<AccoladeCelebrationModal accolade={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders celebration details when an accolade is provided', () => {
    render(<AccoladeCelebrationModal accolade={sampleAccolade} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Ex-Libris Accolade Bestowed')).toBeInTheDocument();
    expect(screen.getByText('Seven-Day Sage')).toBeInTheDocument();
    expect(screen.getByText('“Nulla Dies Sine Linea”')).toBeInTheDocument();
    expect(screen.getByText(sampleAccolade.description)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /place in ex-libris collection/i })).toBeInTheDocument();
  });

  it('dismisses when close button is clicked', () => {
    const onDismiss = vi.fn();
    render(<AccoladeCelebrationModal accolade={sampleAccolade} onDismiss={onDismiss} />);

    const closeBtn = screen.getByRole('button', { name: /dismiss celebration/i });
    fireEvent.click(closeBtn);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses when backdrop is clicked', () => {
    const onDismiss = vi.fn();
    render(<AccoladeCelebrationModal accolade={sampleAccolade} onDismiss={onDismiss} />);

    const backdrop = screen.getByTestId('accolade-celebration-modal');
    fireEvent.click(backdrop);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses when Escape key is pressed', () => {
    const onDismiss = vi.fn();
    render(<AccoladeCelebrationModal accolade={sampleAccolade} onDismiss={onDismiss} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('reads activeCelebration from useAccoladesStore, triggers vibration, stops inner card propagation, and dismisses via acceptance CTA', () => {
    const vibrateMock = vi.fn();
    Object.defineProperty(window.navigator, 'vibrate', {
      configurable: true,
      value: vibrateMock,
    });
    const dismissSpy = vi.spyOn(useAccoladesStore.getState(), 'dismissCelebration');
    useAccoladesStore.setState({ activeCelebration: sampleAccolade });

    render(<AccoladeCelebrationModal />);

    expect(vibrateMock).toHaveBeenCalledWith([35, 60, 35]);
    expect(screen.getByText('Seven-Day Sage')).toBeInTheDocument();

    // Clicking inside the dialog card should stop propagation and not dismiss
    fireEvent.click(screen.getByText('Seven-Day Sage'));
    expect(dismissSpy).not.toHaveBeenCalled();

    // Clicking the primary acceptance button dismisses the active celebration
    fireEvent.click(screen.getByRole('button', { name: /place in ex-libris collection/i }));
    expect(dismissSpy).toHaveBeenCalledTimes(1);
    expect(useAccoladesStore.getState().activeCelebration).toBeNull();
  });

  it('portals into document.body at z-[10010], focuses the celebration card container, and traps Tab and Shift+Tab', () => {
    vi.useFakeTimers();
    const trigger = document.createElement('button');
    trigger.textContent = 'Trigger Celebration';
    document.body.appendChild(trigger);
    trigger.focus();

    const { container } = render(
      <AccoladeCelebrationModal accolade={sampleAccolade} onDismiss={vi.fn()} />
    );

    const dialog = screen.getByTestId('accolade-celebration-modal');
    expect(dialog).toHaveClass('z-[10010]');
    expect(container.firstChild).toBeNull();
    expect(document.body.contains(dialog)).toBe(true);

    act(() => {
      vi.runAllTimers();
    });

    const card = dialog.firstElementChild;
    expect(document.activeElement).toBe(card);

    const closeBtn = screen.getByRole('button', { name: /dismiss celebration/i });
    const acceptBtn = screen.getByRole('button', { name: /place in ex-libris collection/i });

    closeBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(acceptBtn);

    fireEvent.keyDown(window, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(closeBtn);

    document.body.removeChild(trigger);
    vi.useRealTimers();
  });
});

