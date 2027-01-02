import { Link } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";

const STEPS = [
  { title: "Record", text: "Name your tutorial, open the website and do the task once." },
  { title: "Generate Script", text: "TutorialFlow finds each step and writes what the voice will say." },
  { title: "Edit", text: "Change any words you like, then click Save." },
  { title: "Create Video", text: "Pick a voice, click Create Video and download the MP4." },
];

const GOOD_TO_KNOW = [
  "Everything runs on your computer.",
  "Scripts are written offline. For more natural wording, add a free Gemini key in Settings; only step text is sent.",
  "The voices download once (about 330 MB) the first time you create a video.",
  "Typed text and passwords are never recorded.",
  "Names, emails, phone numbers and ID numbers are blurred in the video. Turn this off in the Privacy tab.",
  "Remove or rename a step and the subtitles update by themselves.",
  "Missed something? Click + Add step, pick the time in the recording and type the subtitle; a script line is added for it.",
  "Changed a line later? Click Update Video. Only that line is recorded again.",
];

const TIPS = [
  "Record one task per tutorial.",
  "Pause for a moment after each click.",
  "Check the Privacy tab before creating the video, and add any name it missed.",
];

export function HowItWorksPage() {
  return (
    <section className="how">
      <PageHeader
        title="How it works"
        description="Four steps from a recording to a finished video."
        actions={
          <Link className="button primary" to="/tutorials">
            Go to Tutorials
          </Link>
        }
      />

      <ol className="landing-step-list how-steps">
        {STEPS.map((step, index) => (
          <li key={step.title} className="landing-step">
            <span className="landing-step-number" aria-hidden="true">
              {index + 1}
            </span>
            <div className="grow">
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="how-columns">
        <div className="panel section-card">
          <h2>Good to know</h2>
          <ul>
            {GOOD_TO_KNOW.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="panel section-card">
          <h2>Tips</h2>
          <ul>
            {TIPS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
