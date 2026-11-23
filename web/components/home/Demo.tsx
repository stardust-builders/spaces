import { Icon } from "@/components/ui/Icon";
import { DemoMotion } from "./DemoMotion";

const COUNTERTOPS = "We went with the oak countertops. Delivery is January 12.";
const QUESTION = "When do my countertops arrive?";

function Scenario({ shared }: { shared: boolean }) {
  return (
    <section className={`home-scenario home-scenario-${shared ? "with" : "without"}`}>
      <header>
        <h3>{shared ? "With Spaces" : "Without Spaces"}</h3>
        <span className="home-tag">{shared ? "one shared memory" : "each app starts from zero"}</span>
      </header>
      <div className="home-chat">
        <h4>ChatGPT <span>· Monday</span></h4>
        <p className="home-message home-message-you"><strong>You</strong> {COUNTERTOPS}</p>
        <p className="home-message">{shared ? "Great choice! I've saved that to Spaces." : "Great choice! Oak is warm and durable."}</p>
        {shared && <p className="home-message home-receipt"><Icon name="check" size={14} /><span>Saved to <b>Kitchen renovation</b>: “Chose oak countertops; delivery January 12.”</span></p>}
      </div>
      <div className="home-chat">
        <h4>Claude <span>· Thursday</span></h4>
        <p className="home-message home-message-you"><strong>You</strong> {QUESTION}</p>
        {shared && <p className="home-message home-receipt"><Icon name="check" size={14} /><span>Checked Spaces · found a note ChatGPT saved on Monday</span></p>}
        <p className="home-message">{shared ? "Your oak countertops arrive on January 12. Want a reminder list for delivery day?" : "I don't have any details about your countertops. Could you tell me more?"}</p>
      </div>
    </section>
  );
}

export function Demo() {
  return (
    <section id="how-demo" className="home-band" aria-labelledby="demo-title">
      <div className="home-wrap">
        <h2 id="demo-title">The same week, with and without Spaces.</h2>
        <p className="home-lede">Each app starts from zero, unless they share one memory.</p>
        <DemoMotion>
          <fieldset className="home-demo">
            <legend className="sr">Compare the same week</legend>
            <input className="home-demo-choice sr" type="radio" id="demo-without" name="demo-side" defaultChecked />
            <input className="home-demo-choice sr" type="radio" id="demo-with" name="demo-side" />
            <div className="home-demo-tabs">
              <label htmlFor="demo-without">Without</label>
              <label htmlFor="demo-with">With</label>
            </div>
            <div className="home-demo-panels">
              <Scenario shared={false} />
              <Scenario shared />
            </div>
          </fieldset>
        </DemoMotion>
      </div>
    </section>
  );
}
