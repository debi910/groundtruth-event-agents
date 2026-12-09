import Planner from "../components/Planner";
import JudgesPanel from "../components/JudgesPanel";
import { Pipeline } from "../components/Visuals";

export default function Home() {
  return (
    <>
      <header className="hero">
        <nav className="topbar" aria-label="Site">
          <span className="brand"><span className="logo" aria-hidden="true">◆</span> GroundTruth</span>
          <span className="tag-pill">Event Manager AI</span>
        </nav>
        <div className="hero-grid">
          <div>
            <h1>Event plans that survive <span className="hl">the real world.</span></h1>
            <p className="lede">Three AI agents plan your event. The Devil&apos;s Advocate checks it against real rain records, India&apos;s holiday and exam calendars and city food prices, then sends mistakes back before you book anything.</p>
            <p className="proof"><b>1</b> avoidable mistake in 25 plans <span>vs</span> <b>23</b> from a plain AI prompt</p>
          </div>
          <Pipeline />
        </div>
      </header>
      <main id="main">
        <Planner />
        <JudgesPanel />
      </main>
      <footer className="foot">
        <p>
          Data: <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0) · <a href="https://www.staffnews.in/2026/07/list-of-holidays-for-the-year-2027-gazetted.html">DoPT holidays 2027</a> ·{" "}
          <a href="https://newsonair.gov.in/cbse-releases-2027-board-exam-date-sheet-exams-begin-16th-february/">CBSE 2027 date sheet</a> · <a href="https://www.venuelook.com/costs/venue-prices-in-india">VenueLook price index</a>. AI: Google Gemini. Plans are guidance, not vendor quotes.
        </p>
      </footer>
    </>
  );
}
