import { useEffect, useRef, useState } from "react";
import { voicePreviewUrl } from "../../lib/api";
import type { VoiceOption } from "../../types";
import { Icon } from "../Icon";
import { Segmented } from "../Segmented";

interface Props {
  voices: VoiceOption[];
  speeds: number[];
  voice: string;
  speed: number;
  disabled: boolean;
  onChange: (voice: string, speed: number) => void;
}

/** One short line per voice, shown under its name. */
const VOICE_BLURBS: Record<string, string> = {
  af_heart: "Warm, natural female voice that suits most walkthroughs.",
  af_bella: "Upbeat, friendly female voice.",
  bf_emma: "Soft British female narration.",
  am_michael: "Clear, steady male voice.",
  am_fenrir: "Calm male narration with a deeper tone.",
  bm_george: "Calm British male narration.",
};

function speedWord(value: number) {
  return value === 1 ? "Normal" : value < 1 ? "Slow" : "Brisk";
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

  const selected = voices.find((option) => option.id === voice);

  return (
    <div>
      {error ? <p className="banner error">{error}</p> : null}

      <div className="voice-selected">
        <span className="voice-selected-icon" aria-hidden="true">
          <Icon name="mic" className="icon-lg" />
        </span>
        <div className="grow">
          <strong>Selected: Kokoro — {selected?.label ?? voice}</strong>
          <small>
            {selected ? `${selected.accent} English, ${selected.gender} · ` : ""}
            {speed}× {speedWord(speed)} speed
          </small>
        </div>
        <button
          type="button"
          className="ghost small"
          onClick={() => preview(voice)}
          disabled={Boolean(loading) || disabled}
        >
          <Icon name="play" /> Play sample
        </button>
      </div>

      <div className="field voice-speed">
        <span>Speaking speed</span>
        <Segmented
          label="Speaking speed"
          value={speed}
          onChange={(next) => onChange(voice, next)}
          disabled={disabled}
          options={speeds.map((value) => ({ value, label: `${value}× ${speedWord(value)}` }))}
        />
      </div>

      <h3 className="voice-grid-title">Available AI voices</h3>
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
            <span className="voice-card-main grow">
              <span className="voice-card-title">
                <strong>{option.label}</strong>
                <small>
                  {option.accent} {option.gender}
                </small>
              </span>
              <span className="voice-blurb">{VOICE_BLURBS[option.id] ?? ""}</span>
              <button
                type="button"
                className="voice-sample"
                onClick={(event) => {
                  event.preventDefault();
                  preview(option.id);
                }}
                disabled={Boolean(loading) || disabled}
                aria-label={`Play a sample of ${option.label}`}
              >
                {loading === option.id ? <span className="spinner" aria-hidden="true" /> : <Icon name="play" />}
                Play Sample
              </button>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
