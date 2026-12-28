import { Link } from "react-router-dom";

const STEPS = [
  {
    title: "Record",
    text: "Click New Tutorial, enter the address of any website and click Open. AutoTuto opens it in its own Chrome window. Click Start Recording, do the task once at a normal pace, click Stop Recording, then Save and Continue.",
    detail: "Only the page is captured, never your real mouse pointer. AutoTuto notes where you click and which pages open, but not what you type.",
  },
  {
    title: "Generate Script",
    text: "Click Generate Script. AutoTuto watches the recording, finds each step (\"Enter Username and Password\", \"Click Sign in\", \"Open Candidates\") and writes the narration for every step.",
    detail: "Page names come from the website addresses you visited. Steps it is unsure about are marked so you can check them.",
  },
  {
    title: "Edit the script",
    text: "Read the script and change anything you like: the spoken narration, the on-screen subtitles, the step names. Remove lines you don't need, then click Save Script.",
    detail: "Changed steps? Click Rewrite Script to write new lines from them. Pick one of six voices and a speed, and preview them first.",
  },
  {
    title: "Create Video",
    text: "Click Create Video. AutoTuto records the voice, adds a smooth animated cursor that glides to each click, shows the step subtitles, and exports an MP4 you can download.",
    detail: "If a line takes longer to say than the action on screen, the video pauses on that frame so voice and picture stay in step. Later edits only re-record the lines you changed.",
  },
];

const PRIVATE = [
  "Recording, analysis, voice and video all run on this computer.",
  "Your original recording is never changed. Every output is a new file.",
  "Typed text and passwords are not captured. A password box is only called \"Password\".",
  "Without an AI key, a built-in writer creates the script offline. With a Gemini key, only the step names are sent, never images or screen text.",
];

const TIPS = [
  "Record one task per tutorial, such as \"Add a candidate\".",
  "Pause briefly after each click so the page can load.",
  "Name the tutorial after the task (\"Open TalentHub Candidates\"). The introduction uses that name.",
  "Use test accounts and sample data if the screen shows personal information.",
];

export function HowItWorksPage() {
  return (
    <section className="how">
      <div className="hero">
        <div>
          <p className="eyebrow">How it works</p>
          <h1>From a screen recording to a narrated tutorial</h1>
          <p className="lede">
            AutoTuto turns one recorded walkthrough of a website into a tutorial video with a natural English voice, a
            smooth cursor and step subtitles. You stay in control of every word.
          </p>
        </div>
        <Link className="button primary" to="/">
          Start a Tutorial
        </Link>
      </div>

      <ol className="how-steps">
        {STEPS.map((step, i) => (
          <li key={step.title} className="panel">
            <span className="how-number">{i + 1}</span>
            <div>
              <h2>{step.title}</h2>
              <p>{step.text}</p>
              <p className="note small">{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="how-columns">
        <div className="panel">
          <h2>What stays private</h2>
          <ul>
            {PRIVATE.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="panel">
          <h2>Tips for a good recording</h2>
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
