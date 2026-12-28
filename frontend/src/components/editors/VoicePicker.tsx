import { useEffect, useRef, useState } from "react";
import { voicePreviewUrl } from "../../lib/api";
import type { VoiceOption } from "../../types";

interface Props {
  voices: VoiceOption[];
  speeds: number[];
  voice: string;
  speed: number;
  disabled: boolean;
  onChange: (voice: string, speed: number) => void;
}

export function VoicePicker({ voices, speeds, voice, speed, disabled, onChange }: Props) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => audioRef.current?.pause(), []);

  function preview(voiceId: string) {
    audioRef.current?.pause();
    setLoading(voiceId);
    setError(null);
    const audio = new Audio(voicePreviewUrl(voiceId));
    audioRef.current = audio;
    audio.onplaying = () => setLoading(null);
    audio.onerror = () => {
      setLoading(null);
      setError("Could not play the voice preview.");
    };
    void audio.play().catch(() => setLoading(null));
  }

  return (
    <div>
      <p className="note small" style={{ marginTop: 0 }}>
        Voices run on this computer. The first sample takes a few seconds while the voice model loads (the very first
        time it is downloaded, about 330 MB; see Settings). A new voice or speed is used the next time you create or
        update the video.
      </p>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="voice-grid">
        {voices.map((option) => (
          <label key={option.id} className={`voice-card ${voice === option.id ? "selected" : ""}`}>
            <input
              type="radio"
              name="voice"
              checked={voice === option.id}
              onChange={() => onChange(option.id, speed)}
              disabled={disabled}
            />
            <span className="grow">
              <strong>{option.label}</strong>
              <small>
                {option.accent} · {option.gender}
              </small>
            </span>
            <button
              type="button"
              className="small"
              onClick={(event) => {
                event.preventDefault();
                preview(option.id);
              }}
              disabled={Boolean(loading)}
              aria-label={`Play a sample of ${option.label}`}
            >
              {loading === option.id ? <span className="spinner" aria-hidden="true" /> : <span aria-hidden="true">▶</span>}
              Sample
            </button>
          </label>
        ))}
      </div>
      <label className="field inline-field">
        Speed
        <select value={speed} onChange={(event) => onChange(voice, Number(event.target.value))} disabled={disabled}>
          {speeds.map((value) => (
            <option key={value} value={value}>
              {value === 1 ? "Normal" : value < 1 ? "Slower" : "Faster"} ({value}×)
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
