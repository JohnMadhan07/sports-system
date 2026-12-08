// Rating display rules shared by the API and the client. No imports, so both builds can use it.

export type RatingKind = "doubles" | "mixed";
export type Grade = "A" | "B" | "C" | "D" | "E";

export const GRADE_BANDS: { grade: Grade; min: number }[] = [
  { grade: "A", min: 1900 },
  { grade: "B", min: 1700 },
  { grade: "C", min: 1500 },
  { grade: "D", min: 1300 },
  { grade: "E", min: -Infinity },
];

export function gradeOf(rating: number): Grade {
  return GRADE_BANDS.find((b) => rating >= b.min)!.grade;
}

/** A, B, C... where A is highest. Returns true if `a` is a higher grade than `b`. */
export function gradeAbove(a: Grade, b: Grade): boolean {
  return a < b;
}

/** Players show "Provisional" for their first 3 rated events. */
export const PROVISIONAL_EVENTS = 3;

// ---- Sign-up questions -> provisional starting rating ----------------------
// Open question in the spec: this mapping is a first proposal, tuned after real events.
// The organiser reviews every entry and can override the starting rating.

export const SIGNUP_QUESTIONS = {
  years: {
    label: "How many years have you played regularly?",
    options: [
      { value: "lt1", label: "Less than 1 year", points: -150 },
      { value: "1to3", label: "1 to 3 years", points: -50 },
      { value: "3to6", label: "3 to 6 years", points: 25 },
      { value: "6plus", label: "More than 6 years", points: 100 },
    ],
  },
  highestCategory: {
    label: "What is the highest tournament category you have entered?",
    options: [
      { value: "none", label: "I haven't played a tournament", points: -100 },
      { value: "beginner", label: "Beginner / novice", points: -25 },
      { value: "intermediate", label: "Intermediate", points: 50 },
      { value: "advanced", label: "Advanced", points: 150 },
      { value: "open", label: "Open / district / state", points: 250 },
    ],
  },
  bestResult: {
    label: "What is your best tournament result?",
    options: [
      { value: "none", label: "No knockout wins yet", points: 0 },
      { value: "quarterfinal", label: "Quarterfinal", points: 25 },
      { value: "semifinal", label: "Semifinal", points: 50 },
      { value: "final", label: "Runner-up", points: 75 },
      { value: "winner", label: "Winner", points: 100 },
    ],
  },
  coaching: {
    label: "Do you play in a coaching batch or academy?",
    options: [
      { value: "never", label: "No", points: 0 },
      { value: "past", label: "I used to", points: 25 },
      { value: "current", label: "Yes, currently", points: 50 },
    ],
  },
} as const;

export type SignupAnswers = {
  [K in keyof typeof SIGNUP_QUESTIONS]: (typeof SIGNUP_QUESTIONS)[K]["options"][number]["value"];
};

export const START_BASE = 1500;
export const START_MIN = 1100;
export const START_MAX = 2000;
/** Glicko-2 default RD for an unknown player: moves fast over the first events. */
export const START_RD = 350;
export const START_VOLATILITY = 0.06;

export function startingRating(answers: SignupAnswers): number {
  let r = START_BASE;
  for (const key of Object.keys(SIGNUP_QUESTIONS) as (keyof SignupAnswers)[]) {
    const opts: readonly { value: string; points: number }[] = SIGNUP_QUESTIONS[key].options;
    r += opts.find((o) => o.value === answers[key])?.points ?? 0;
  }
  return Math.min(START_MAX, Math.max(START_MIN, r));
}

/** "Season Opener · Feb 2027!" -> "season-opener-feb-2027" (used for event links). */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}
