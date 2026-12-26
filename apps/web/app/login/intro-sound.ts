// Start the context during the submit gesture, before the authentication request.
export function prepareIntroSound() {
  if (!window.AudioContext || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return null;
  try {
    const context = new AudioContext();
    void context.resume().catch(() => {});
    return context;
  } catch {
    // A browser or device can disable audio independently of sign-in.
    return null;
  }
}

export function playIntroSound(context: AudioContext | null) {
  if (context?.state !== 'running') return;
  const start = context.currentTime + 0.02;
  // Two soft notes during the outline and a resolving note as the name slides out.
  const notes = [
    { frequency: 392, offset: 0, duration: 0.7 },
    { frequency: 587.33, offset: 0.32, duration: 0.76 },
    { frequency: 783.99, offset: 0.87, duration: 0.86 },
  ];
  for (const { frequency, offset, duration } of notes) {
    const at = start + offset;
    const tone = context.createOscillator();
    const envelope = context.createGain();
    tone.frequency.value = frequency;
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(0.065, at + 0.04);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    tone.connect(envelope).connect(context.destination);
    tone.start(at);
    tone.stop(at + duration);
  }
}
