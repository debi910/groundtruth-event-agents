import Planner from "../components/Planner";
import JudgesPanel from "../components/JudgesPanel";

export default function Home() {
  return (
    <>
      <header className="hero">
        <p className="eyebrow">Event Manager AI · PromptWars × Syntax Squad</p>
        <h1>GroundTruth</h1>
        <p className="lede">
          Three agents plan your event. The Devil&apos;s Advocate checks every plan against the real world (10 years of rain
          records, the official 2027 holiday list and city plate prices) and sends mistakes back before you book anything.
        </p>
      </header>
      <main id="main">
        <Planner />
        <JudgesPanel />
      </main>
      <footer className="foot">
        <p>
          Data: <a href="https://www.venuelook.com/costs/venue-prices-in-india">VenueLook Price Index (Dec 2026)</a> ·{" "}
          <a href="https://www.staffnews.in/2026/07/list-of-holidays-for-the-year-2027-gazetted.html">DoPT gazetted holidays 2027</a> ·{" "}
          <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0). AI: Google Gemini. Plans are guidance, not vendor quotes.
        </p>
      </footer>
    </>
  );
}
