import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { VOICES } from "../../../shared/pipelineTypes";
import { HeroIllustration } from "../components/HeroIllustration";
import { Icon, type IconName } from "../components/Icon";
import { useNewTutorial } from "../hooks/useNewTutorial";
import { finalVideoUrl, getAnalysis, getPrivacy, getVoiceState, listTutorials } from "../lib/api";
import { formatDuration } from "../lib/format";
import type { Tutorial } from "../types";

interface Step {
  title: string;
  text: string;
  chip: string;
  icon: IconName;
}

const STEPS: Step[] = [
  {
    title: "Record your website",
    text: "Enter any URL and launch an isolated Chrome or Edge window. TutorialFlow captures only the page viewport, your clicks and page changes — never your desktop or typed passwords.",
    chip: "Smooth cursor",
    icon: "cursor",
  },
  {
    title: "Generate a script",
    text: "TutorialFlow groups your captured clicks into clear steps and drafts natural narration and on-screen subtitles, using Gemini AI or the built-in offline writer.",
    chip: "Gemini + offline",
    icon: "sparkles",
  },
  {
    title: "Edit steps and narration",
    text: "Refine any subtitle or spoken line, add a step, jump to its moment in the recording, and pick from natural local Kokoro voices.",
    chip: "Synced timeline",
    icon: "captions",
  },
  {
    title: "Protect sensitive information",
    text: "Names, emails, phone numbers and ID numbers are found automatically and blurred in the video. Untick anything that is not personal, or add a word before rendering.",
    chip: "Auto-blur PII",
    icon: "shield",
  },
  {
    title: "Generate and download your video",
    text: "Render the final MP4 with a synced voice, subtitles and smooth cursor. Change the script at any time and update the video in one click.",
    chip: "MP4 export",
    icon: "download",
  },
];

const FAQ = [
  {
    question: "Does TutorialFlow record my whole screen?",
    answer:
      "No. TutorialFlow opens an isolated Chrome or Edge window and captures only that browser viewport — your other desktop windows and apps stay private.",
  },
  {
    question: "Can I edit the script without re-recording?",
    answer:
      "Yes. Change any line, subtitle or voice at any time, then click Update Video. Only the lines that changed are recorded again.",
  },
  {
    question: "What happens if I don't have a Gemini API key?",
    answer:
      "TutorialFlow includes a built-in offline script writer that turns your captured clicks into steps and narration with no cloud calls.",
  },
  {
    question: "How does automatic privacy blur work?",
    answer:
      "Personal details are found in the text of your recording and blurred automatically. Review the list in the Privacy tab, untick mistakes or add missed words before exporting.",
  },
];

interface SampleInfo {
  tutorial: Tutorial;
  steps: number;
  blurs: number;
  voiceLabel: string;
}

/** One finished tutorial, shown as a sample. Optional: hidden when nothing has been rendered yet. */
function useSample() {
  const [sample, setSample] = useState<SampleInfo | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const tutorials = await listTutorials();
        const done = tutorials.find((tutorial) => tutorial.stage.hasFinal && tutorial.recordingFile);
        if (!done) return;
        const [analysis, privacy, voiceState] = await Promise.all([
          getAnalysis(done.id).catch(() => null),
          getPrivacy(done.id).catch(() => null),
          getVoiceState(done.id).catch(() => null),
        ]);
        if (!alive) return;
        setSample({
          tutorial: done,
          steps: analysis?.steps.length ?? 0,
          blurs: privacy ? privacy.items.filter((item) => item.hidden).length : 0,
          voiceLabel: VOICES.find((voice) => voice.id === voiceState?.voice)?.label ?? "Heart",
        });
      } catch {
        // The sample section is optional; the page works without it.
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return sample;
}

export function LandingPage() {
  const [error, setError] = useState<string | null>(null);
  const { start, creating } = useNewTutorial(setError);
  const sample = useSample();

  return (
    <section className="landing">
      <div className="landing-hero">
        <div className="landing-hero-copy">
          <p className="eyebrow">Tutorial videos without editing</p>
          <h1>Record a task once. Get a narrated tutorial video.</h1>
          <p className="lede">
            TutorialFlow watches you use any website, writes the script, then adds a natural voice, a smooth cursor and
            step subtitles. You get an MP4 ready to share.
          </p>
          {error ? (
            <p className="banner error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="controls">
            <button className="primary large" onClick={() => void start()} disabled={creating}>
              <Icon name="plus" />
              {creating ? "Creating…" : "Create your first tutorial"}
            </button>
            <a className="button large" href="#steps">
              Explore the 5 steps
            </a>
          </div>
          <p className="note small">Runs on your computer. No account needed.</p>
        </div>
        <HeroIllustration />
      </div>

      <section id="steps" className="landing-steps" aria-labelledby="steps-heading">
        <h2 id="steps-heading">Five steps from recording to MP4</h2>
        <p className="section-sub">No microphone, video timeline experience, or manual cursor editing required.</p>
        <ol className="landing-step-list">
          {STEPS.map((step, index) => (
            <li key={step.title} className="landing-step">
              <span className="landing-step-number" aria-hidden="true">
                {index + 1}
              </span>
              <div className="grow">
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
              <span className="chip">
                <Icon name={step.icon} />
                {step.chip}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {sample ? (
        <section className="landing-sample" aria-labelledby="sample-heading">
          <div className="landing-sample-media">
            <video className="landing-sample-video" src={finalVideoUrl(sample.tutorial)} controls playsInline preload="metadata" />
          </div>
          <div className="landing-sample-copy">
            <span className="eyebrow-chip">Sample output</span>
            <h2 id="sample-heading">See a finished tutorial</h2>
            <p>
              Recorded in {formatDuration(sample.tutorial.durationMs)} with {sample.tutorial.clickCount} clicks.
              TutorialFlow grouped the clicks into {sample.steps} steps
              {sample.blurs ? `, blurred ${sample.blurs} personal details` : ""} and exported an MP4.
            </p>
            <div className="chip-row">
              <span className="chip">Kokoro {sample.voiceLabel}</span>
              <span className="chip">{sample.blurs} PII blurs</span>
              <span className="chip">MP4 export</span>
            </div>
          </div>
        </section>
      ) : null}

      <section className="landing-faq" aria-labelledby="faq-heading">
        <div className="section-head-row">
          <div>
            <h2 id="faq-heading">Frequently asked questions</h2>
            <p className="section-sub">Quick answers about recording, local voice synthesis, and privacy protection.</p>
          </div>
          <Link className="button" to="/how-it-works">
            Read the short guide
            <Icon name="arrow-right" />
          </Link>
        </div>
        <div className="faq-grid">
          {FAQ.map((item) => (
            <div key={item.question} className="faq-card">
              <h3>{item.question}</h3>
              <p>{item.answer}</p>
            </div>
          ))}
        </div>
      </section>
    </section>
  );
}
