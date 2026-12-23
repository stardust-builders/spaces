"use client";

import { useState } from "react";

const conditions = [
  { label: "Without memory", average: 3.8125, correct: 0, style: undefined },
  { label: "With Spaces", average: 7.4375, correct: 11, style: "on" },
  { label: "Facts supplied directly", average: 9.25, correct: 14, style: "ref" },
];

export function AnswerQuality() {
  const [showCorrect, setShowCorrect] = useState(false);
  const denominator = showCorrect ? 16 : 10;

  return (
    <section aria-labelledby="answer-quality">
      <div className="title"><span className="index" aria-hidden="true">02</span><h2 id="answer-quality">Answer quality</h2></div>
      <nav aria-label="Scoring method">
        <button type="button" aria-pressed={!showCorrect} onClick={() => setShowCorrect(false)}>Average score</button>
        <button type="button" aria-pressed={showCorrect} onClick={() => setShowCorrect(true)}>Fully correct</button>
      </nav>
      <div aria-live="polite">
        {conditions.map(condition => {
          const score = showCorrect ? condition.correct : condition.average;
          return (
            <div key={condition.label}>
              <div className="row">
                {condition.label}<b>{showCorrect ? score : score.toFixed(1)} / {denominator}</b>
              </div>
              <div className="bar" aria-hidden="true">
                <i className={condition.style} style={{ width: `${score / denominator * 100}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <p className="caption">
        {showCorrect
          ? "A fully correct answer met every requirement. Spaces improved three answers that still missed details."
          : "The last row shows what the same app could do when given the relevant facts up front."}
      </p>
    </section>
  );
}
