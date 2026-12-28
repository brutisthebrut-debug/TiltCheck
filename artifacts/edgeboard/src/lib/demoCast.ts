// FICTIONAL DEMO CAST fixture. Invented TEST players and plays only.
// Source: deterministic playbook engine seed 20261227 (Dec 27, 2026 plan).
// This module is static data: it creates no database rows, calls no API,
// and emits no analytics. Every record carries the is_test_demo class
// label so any future counting surface must exclude it from founder
// counts, peer benchmarking, reviewer denominator, and analytics funnels.
// Amounts, stakes, profit, and bankroll are omitted entirely (null), and
// unshared rationale is null. TEST cast is never users, results, or proof.

export const DEMO_CAST_BANNER =
  "FICTIONAL DEMO CAST. Invented players and plays. Not real users, results, or proof."

export const DEMO_CAST_CLASS = "is_test_demo" as const

export type DemoCastLabel = {
  classLabel: typeof DEMO_CAST_CLASS
  isTest: true
  isDemo: true
  amount: null
}

export type DemoCastWeekCounts = DemoCastLabel & {
  week: number
  plays: number
  passes: number
  sound: number
  mixed: number
  flawed: number
  reviewed: number
}

export type DemoCastMember = DemoCastLabel & {
  id: string
  name: string
  method: string
  methodLabel: string
  methodology: string
  weeks: DemoCastWeekCounts[]
}

export type DemoCastReceipt = (DemoCastLabel & {
  slot: "Sharpest Read" | "Sound Loss" | "Honest Flawed" | "Best Pass"
  id: string
  week: number
  castId: string
  name: string
  pick: string
  legs: number
  result: string
  grade: string
  gradeScore: number
  reviewed: boolean
  rationale: string | null
}) | null

export type DemoCastPassReceipt = DemoCastLabel & {
  id: string
  week: number
  castId: string
  name: string
  reason: string
  implied: number
  estimate: number | null
}

export type DemoCastWeek = DemoCastLabel & {
  week: number
  plays: number
  passes: number
  receipts: DemoCastReceipt[]
  passReceipts: DemoCastPassReceipt[]
  changedMindCount: number
}

type Raw<T> = Omit<T, keyof DemoCastLabel>
type DemoCastFixture = {
  cast: (Omit<Raw<DemoCastMember>, "weeks"> & { weeks: Raw<DemoCastWeekCounts>[] })[]
  weeks: (Omit<Raw<DemoCastWeek>, "receipts" | "passReceipts"> & {
    receipts: (Raw<NonNullable<DemoCastReceipt>> | null)[]
    passReceipts: Raw<DemoCastPassReceipt>[]
  })[]
}

const fixture: DemoCastFixture = {
 "cast": [
  {
   "id": "test-price",
   "name": "TEST Price-First Priya",
   "method": "price_shopper",
   "methodLabel": "Price-first",
   "methodology": "Estimate versus implied probability; pass below threshold.",
   "weeks": [
    {
     "week": 1,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 2,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 3,
     "plays": 1,
     "passes": 2,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 4,
     "plays": 0,
     "passes": 2,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 5,
     "plays": 0,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 6,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 7,
     "plays": 1,
     "passes": 2,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 8,
     "plays": 0,
     "passes": 2,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    }
   ]
  },
  {
   "id": "test-narrative",
   "name": "TEST Narrative Nate",
   "method": "narrative_fan",
   "methodLabel": "Narrative fan",
   "methodology": "Story and form first; confidence can outrun price.",
   "weeks": [
    {
     "week": 1,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 1,
     "reviewed": 2
    },
    {
     "week": 2,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 1,
     "reviewed": 1
    },
    {
     "week": 3,
     "plays": 4,
     "passes": 0,
     "sound": 0,
     "mixed": 4,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 4,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 0,
     "flawed": 1,
     "reviewed": 1
    },
    {
     "week": 5,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 6,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 7,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 2,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 8,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 0,
     "flawed": 1,
     "reviewed": 0
    }
   ]
  },
  {
   "id": "test-parlay",
   "name": "TEST Parlay Pam",
   "method": "parlay_social",
   "methodLabel": "Parlay social",
   "methodology": "Small ticket, many legs, sweat and screenshot value.",
   "weeks": [
    {
     "week": 1,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 1,
     "reviewed": 2
    },
    {
     "week": 2,
     "plays": 2,
     "passes": 1,
     "sound": 0,
     "mixed": 2,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 3,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 2,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 4,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 5,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 2,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 6,
     "plays": 3,
     "passes": 0,
     "sound": 2,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 3
    },
    {
     "week": 7,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 8,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 2,
     "flawed": 0,
     "reviewed": 1
    }
   ]
  },
  {
   "id": "test-system",
   "name": "TEST System Sam",
   "method": "system_follower",
   "methodLabel": "System follower",
   "methodology": "Fixed rules, flat approach, records context.",
   "weeks": [
    {
     "week": 1,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 2,
     "plays": 1,
     "passes": 2,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 3,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 4,
     "plays": 3,
     "passes": 0,
     "sound": 3,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 3
    },
    {
     "week": 5,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 6,
     "plays": 2,
     "passes": 0,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 7,
     "plays": 0,
     "passes": 2,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 8,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    }
   ]
  },
  {
   "id": "test-chaser",
   "name": "TEST Chaser Tina",
   "method": "chaser",
   "methodLabel": "Chaser circuit",
   "methodology": "Loss triggers urge; private pause circuit, never crew shame.",
   "weeks": [
    {
     "week": 1,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 0,
     "flawed": 1,
     "reviewed": 1
    },
    {
     "week": 2,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 0,
     "flawed": 1,
     "reviewed": 0
    },
    {
     "week": 3,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 4,
     "plays": 0,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 5,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 1,
     "reviewed": 1
    },
    {
     "week": 6,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 1,
     "reviewed": 2
    },
    {
     "week": 7,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 2,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 8,
     "plays": 1,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 1,
     "reviewed": 0
    }
   ]
  },
  {
   "id": "test-fantasy",
   "name": "TEST Fantasy Fran",
   "method": "fantasy_crossover",
   "methodLabel": "Fantasy crossover",
   "methodology": "Player-role knowledge transferred to props and parlays.",
   "weeks": [
    {
     "week": 1,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 2,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 3,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 4,
     "plays": 0,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 5,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 6,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 7,
     "plays": 2,
     "passes": 0,
     "sound": 1,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 8,
     "plays": 3,
     "passes": 0,
     "sound": 2,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 2
    }
   ]
  },
  {
   "id": "test-quiet",
   "name": "TEST Quiet Quinn",
   "method": "quiet_tracker",
   "methodLabel": "Quiet tracker",
   "methodology": "Private logging, low sharing, returns for recap.",
   "weeks": [
    {
     "week": 1,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 2,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 3,
     "plays": 2,
     "passes": 0,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 4,
     "plays": 2,
     "passes": 0,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 5,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 6,
     "plays": 2,
     "passes": 0,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 7,
     "plays": 2,
     "passes": 0,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 8,
     "plays": 2,
     "passes": 1,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    }
   ]
  },
  {
   "id": "test-captain",
   "name": "TEST Captain Cole",
   "method": "crew_captain",
   "methodLabel": "Crew captain",
   "methodology": "Ritual keeper, receipt reveal, process reactions.",
   "weeks": [
    {
     "week": 1,
     "plays": 3,
     "passes": 0,
     "sound": 3,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 3
    },
    {
     "week": 2,
     "plays": 3,
     "passes": 0,
     "sound": 2,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 3
    },
    {
     "week": 3,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 4,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 5,
     "plays": 3,
     "passes": 1,
     "sound": 3,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 3
    },
    {
     "week": 6,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 7,
     "plays": 4,
     "passes": 0,
     "sound": 4,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 3
    },
    {
     "week": 8,
     "plays": 2,
     "passes": 0,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    }
   ]
  },
  {
   "id": "test-pass",
   "name": "TEST Pass Captain Paula",
   "method": "pass_discipline",
   "methodLabel": "Pass discipline",
   "methodology": "Considered-bet record plus if-then pass rule.",
   "weeks": [
    {
     "week": 1,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 2,
     "plays": 0,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 3,
     "plays": 2,
     "passes": 1,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 4,
     "plays": 1,
     "passes": 2,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 5,
     "plays": 0,
     "passes": 2,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 6,
     "plays": 0,
     "passes": 4,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 7,
     "plays": 2,
     "passes": 0,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 8,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    }
   ]
  },
  {
   "id": "test-newbie",
   "name": "TEST Newbie Nina",
   "method": "newbie_learner",
   "methodLabel": "Newbie learner",
   "methodology": "Plain language and price comprehension first.",
   "weeks": [
    {
     "week": 1,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 2,
     "plays": 2,
     "passes": 0,
     "sound": 0,
     "mixed": 2,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 3,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 4,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 5,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 6,
     "plays": 2,
     "passes": 0,
     "sound": 1,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 2
    },
    {
     "week": 7,
     "plays": 0,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 8,
     "plays": 1,
     "passes": 0,
     "sound": 0,
     "mixed": 1,
     "flawed": 0,
     "reviewed": 0
    }
   ]
  },
  {
   "id": "test-absent",
   "name": "TEST Returning Rue",
   "method": "quiet_tracker",
   "methodLabel": "Quiet tracker",
   "methodology": "Private logging, low sharing, returns for recap.",
   "weeks": [
    {
     "week": 1,
     "plays": 0,
     "passes": 2,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 2,
     "plays": 1,
     "passes": 1,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 3,
     "plays": 0,
     "passes": 0,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 4,
     "plays": 0,
     "passes": 0,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 5,
     "plays": 2,
     "passes": 1,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 6,
     "plays": 2,
     "passes": 0,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 7,
     "plays": 3,
     "passes": 0,
     "sound": 3,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 8,
     "plays": 2,
     "passes": 1,
     "sound": 2,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 2
    }
   ]
  },
  {
   "id": "test-sharpish",
   "name": "TEST Sharpish Steve",
   "method": "price_shopper",
   "methodLabel": "Price-first",
   "methodology": "Estimate versus implied probability; pass below threshold.",
   "weeks": [
    {
     "week": 1,
     "plays": 1,
     "passes": 2,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 2,
     "plays": 0,
     "passes": 2,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 3,
     "plays": 0,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 4,
     "plays": 0,
     "passes": 2,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 5,
     "plays": 0,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 6,
     "plays": 1,
     "passes": 0,
     "sound": 1,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 1
    },
    {
     "week": 7,
     "plays": 0,
     "passes": 3,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    },
    {
     "week": 8,
     "plays": 0,
     "passes": 1,
     "sound": 0,
     "mixed": 0,
     "flawed": 0,
     "reviewed": 0
    }
   ]
  }
 ],
 "weeks": [
  {
   "week": 1,
   "plays": 15,
   "passes": 4,
   "receipts": [
    {
     "slot": "Sharpest Read",
     "id": "test-captain-w1-1",
     "week": 1,
     "castId": "test-captain",
     "name": "TEST Captain Cole",
     "pick": "Moonlight Aces",
     "legs": 1,
     "result": "Won",
     "grade": "Sound",
     "gradeScore": 91.0,
     "reviewed": true,
     "rationale": "Locked for crew reveal; grade process Monday."
    },
    {
     "slot": "Sound Loss",
     "id": "test-sharpish-w1-1",
     "week": 1,
     "castId": "test-sharpish",
     "name": "TEST Sharpish Steve",
     "pick": "Glass Harbor",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 90.1,
     "reviewed": true,
     "rationale": null
    },
    {
     "slot": "Honest Flawed",
     "id": "test-parlay-w1-1",
     "week": 1,
     "castId": "test-parlay",
     "name": "TEST Parlay Pam",
     "pick": "Velvet Foxes",
     "legs": 5,
     "result": "Lost",
     "grade": "Flawed",
     "gradeScore": 43.7,
     "reviewed": true,
     "rationale": "Each leg looks playable; weakest leg named before lock."
    }
   ],
   "passReceipts": [
    {
     "id": "test-absent-w1-pass-1",
     "week": 1,
     "castId": "test-absent",
     "name": "TEST Returning Rue",
     "reason": "considered_pass",
     "implied": 0.646,
     "estimate": 0.722
    },
    {
     "id": "test-absent-w1-pass-2",
     "week": 1,
     "castId": "test-absent",
     "name": "TEST Returning Rue",
     "reason": "considered_pass",
     "implied": 0.553,
     "estimate": 0.674
    },
    {
     "id": "test-sharpish-w1-pass-3",
     "week": 1,
     "castId": "test-sharpish",
     "name": "TEST Sharpish Steve",
     "reason": "considered_pass",
     "implied": 0.582,
     "estimate": 0.541
    }
   ],
   "changedMindCount": 2
  },
  {
   "week": 2,
   "plays": 15,
   "passes": 9,
   "receipts": [
    {
     "slot": "Sharpest Read",
     "id": "test-captain-w2-5",
     "week": 2,
     "castId": "test-captain",
     "name": "TEST Captain Cole",
     "pick": "Velvet Foxes",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 90.1,
     "reviewed": true,
     "rationale": "Locked for crew reveal; grade process Monday."
    },
    {
     "slot": "Sound Loss",
     "id": "test-absent-w2-1",
     "week": 2,
     "castId": "test-absent",
     "name": "TEST Returning Rue",
     "pick": "Velvet Foxes",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 87.6,
     "reviewed": true,
     "rationale": null
    },
    {
     "slot": "Honest Flawed",
     "id": "test-narrative-w2-4",
     "week": 2,
     "castId": "test-narrative",
     "name": "TEST Narrative Nate",
     "pick": "Velvet Foxes",
     "legs": 1,
     "result": "Won",
     "grade": "Flawed",
     "gradeScore": 41.6,
     "reviewed": true,
     "rationale": null
    }
   ],
   "passReceipts": [
    {
     "id": "test-absent-w2-pass-1",
     "week": 2,
     "castId": "test-absent",
     "name": "TEST Returning Rue",
     "reason": "considered_pass",
     "implied": 0.544,
     "estimate": 0.621
    },
    {
     "id": "test-fantasy-w2-pass-2",
     "week": 2,
     "castId": "test-fantasy",
     "name": "TEST Fantasy Fran",
     "reason": "considered_pass",
     "implied": 0.427,
     "estimate": 0.49
    },
    {
     "id": "test-parlay-w2-pass-3",
     "week": 2,
     "castId": "test-parlay",
     "name": "TEST Parlay Pam",
     "reason": "considered_pass",
     "implied": 0.534,
     "estimate": 0.661
    }
   ],
   "changedMindCount": 1
  },
  {
   "week": 3,
   "plays": 16,
   "passes": 6,
   "receipts": [
    {
     "slot": "Sharpest Read",
     "id": "test-price-w3-3",
     "week": 3,
     "castId": "test-price",
     "name": "TEST Price-First Priya",
     "pick": "Moonlight Aces",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 94.9,
     "reviewed": true,
     "rationale": "My estimate beats implied price; stake flat; pass if price moves."
    },
    {
     "slot": "Sound Loss",
     "id": "test-system-w3-3",
     "week": 3,
     "castId": "test-system",
     "name": "TEST System Sam",
     "pick": "Copper Wolves",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 91.9,
     "reviewed": true,
     "rationale": null
    },
    null
   ],
   "passReceipts": [
    {
     "id": "test-newbie-w3-pass-1",
     "week": 3,
     "castId": "test-newbie",
     "name": "TEST Newbie Nina",
     "reason": "considered_pass",
     "implied": 0.664,
     "estimate": 0.843
    },
    {
     "id": "test-pass-w3-pass-2",
     "week": 3,
     "castId": "test-pass",
     "name": "TEST Pass Captain Paula",
     "reason": "considered_pass",
     "implied": 0.471,
     "estimate": 0.395
    },
    {
     "id": "test-price-w3-pass-3",
     "week": 3,
     "castId": "test-price",
     "name": "TEST Price-First Priya",
     "reason": "considered_pass",
     "implied": 0.377,
     "estimate": 0.415
    }
   ],
   "changedMindCount": 1
  },
  {
   "week": 4,
   "plays": 10,
   "passes": 8,
   "receipts": [
    {
     "slot": "Sharpest Read",
     "id": "test-system-w4-4",
     "week": 4,
     "castId": "test-system",
     "name": "TEST System Sam",
     "pick": "Static Kings",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 91.3,
     "reviewed": true,
     "rationale": "Rule triggered, flat stake, no exception chasing."
    },
    {
     "slot": "Sound Loss",
     "id": "test-system-w4-5",
     "week": 4,
     "castId": "test-system",
     "name": "TEST System Sam",
     "pick": "Neon Comets",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 85.8,
     "reviewed": true,
     "rationale": "Rule triggered, flat stake, no exception chasing."
    },
    {
     "slot": "Honest Flawed",
     "id": "test-narrative-w4-9",
     "week": 4,
     "castId": "test-narrative",
     "name": "TEST Narrative Nate",
     "pick": "Static Kings",
     "legs": 1,
     "result": "Lost",
     "grade": "Flawed",
     "gradeScore": 41.0,
     "reviewed": true,
     "rationale": "Matchup feels right and recent form backs it; confidence may be story-led."
    }
   ],
   "passReceipts": [
    {
     "id": "test-chaser-w4-pass-1",
     "week": 4,
     "castId": "test-chaser",
     "name": "TEST Chaser Tina",
     "reason": "considered_pass",
     "implied": 0.571,
     "estimate": 0.868
    },
    {
     "id": "test-fantasy-w4-pass-2",
     "week": 4,
     "castId": "test-fantasy",
     "name": "TEST Fantasy Fran",
     "reason": "considered_pass",
     "implied": 0.409,
     "estimate": 0.436
    },
    {
     "id": "test-pass-w4-pass-3",
     "week": 4,
     "castId": "test-pass",
     "name": "TEST Pass Captain Paula",
     "reason": "considered_pass",
     "implied": 0.434,
     "estimate": 0.42
    }
   ],
   "changedMindCount": 1
  },
  {
   "week": 5,
   "plays": 14,
   "passes": 7,
   "receipts": [
    {
     "slot": "Sharpest Read",
     "id": "test-system-w5-7",
     "week": 5,
     "castId": "test-system",
     "name": "TEST System Sam",
     "pick": "Static Kings",
     "legs": 1,
     "result": "Won",
     "grade": "Sound",
     "gradeScore": 85.6,
     "reviewed": true,
     "rationale": "Rule triggered, flat stake, no exception chasing."
    },
    {
     "slot": "Sound Loss",
     "id": "test-absent-w5-3",
     "week": 5,
     "castId": "test-absent",
     "name": "TEST Returning Rue",
     "pick": "Velvet Foxes",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 85.3,
     "reviewed": false,
     "rationale": null
    },
    {
     "slot": "Honest Flawed",
     "id": "test-chaser-w5-5",
     "week": 5,
     "castId": "test-chaser",
     "name": "TEST Chaser Tina",
     "pick": "Copper Wolves",
     "legs": 4,
     "result": "Lost",
     "grade": "Flawed",
     "gradeScore": 34.7,
     "reviewed": false,
     "rationale": "Want action after loss; urge named before any decision."
    }
   ],
   "passReceipts": [
    {
     "id": "test-absent-w5-pass-1",
     "week": 5,
     "castId": "test-absent",
     "name": "TEST Returning Rue",
     "reason": "considered_pass",
     "implied": 0.597,
     "estimate": 0.667
    },
    {
     "id": "test-captain-w5-pass-2",
     "week": 5,
     "castId": "test-captain",
     "name": "TEST Captain Cole",
     "reason": "considered_pass",
     "implied": 0.46,
     "estimate": 0.68
    },
    {
     "id": "test-pass-w5-pass-3",
     "week": 5,
     "castId": "test-pass",
     "name": "TEST Pass Captain Paula",
     "reason": "considered_pass",
     "implied": 0.412,
     "estimate": 0.383
    }
   ],
   "changedMindCount": 1
  },
  {
   "week": 6,
   "plays": 18,
   "passes": 6,
   "receipts": [
    {
     "slot": "Sharpest Read",
     "id": "test-sharpish-w6-2",
     "week": 6,
     "castId": "test-sharpish",
     "name": "TEST Sharpish Steve",
     "pick": "Neon Comets",
     "legs": 1,
     "result": "Won",
     "grade": "Sound",
     "gradeScore": 94.7,
     "reviewed": true,
     "rationale": "My estimate beats implied price; stake flat; pass if price moves."
    },
    {
     "slot": "Sound Loss",
     "id": "test-price-w6-4",
     "week": 6,
     "castId": "test-price",
     "name": "TEST Price-First Priya",
     "pick": "Glass Harbor",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 88.6,
     "reviewed": true,
     "rationale": null
    },
    {
     "slot": "Honest Flawed",
     "id": "test-chaser-w6-6",
     "week": 6,
     "castId": "test-chaser",
     "name": "TEST Chaser Tina",
     "pick": "Moonlight Aces",
     "legs": 1,
     "result": "Won",
     "grade": "Flawed",
     "gradeScore": 42.8,
     "reviewed": true,
     "rationale": "Want action after loss; urge named before any decision."
    }
   ],
   "passReceipts": [
    {
     "id": "test-fantasy-w6-pass-1",
     "week": 6,
     "castId": "test-fantasy",
     "name": "TEST Fantasy Fran",
     "reason": "considered_pass",
     "implied": 0.608,
     "estimate": 0.581
    },
    {
     "id": "test-pass-w6-pass-2",
     "week": 6,
     "castId": "test-pass",
     "name": "TEST Pass Captain Paula",
     "reason": "considered_pass",
     "implied": 0.602,
     "estimate": 0.724
    },
    {
     "id": "test-pass-w6-pass-3",
     "week": 6,
     "castId": "test-pass",
     "name": "TEST Pass Captain Paula",
     "reason": "considered_pass",
     "implied": 0.523,
     "estimate": 0.539
    }
   ],
   "changedMindCount": 0
  },
  {
   "week": 7,
   "plays": 19,
   "passes": 8,
   "receipts": [
    {
     "slot": "Sharpest Read",
     "id": "test-captain-w7-15",
     "week": 7,
     "castId": "test-captain",
     "name": "TEST Captain Cole",
     "pick": "Neon Comets",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 97.1,
     "reviewed": true,
     "rationale": "Locked for crew reveal; grade process Monday."
    },
    {
     "slot": "Sound Loss",
     "id": "test-quiet-w7-11",
     "week": 7,
     "castId": "test-quiet",
     "name": "TEST Quiet Quinn",
     "pick": "Static Kings",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 90.2,
     "reviewed": true,
     "rationale": null
    },
    null
   ],
   "passReceipts": [
    {
     "id": "test-newbie-w7-pass-1",
     "week": 7,
     "castId": "test-newbie",
     "name": "TEST Newbie Nina",
     "reason": "considered_pass",
     "implied": 0.556,
     "estimate": 0.736
    },
    {
     "id": "test-price-w7-pass-2",
     "week": 7,
     "castId": "test-price",
     "name": "TEST Price-First Priya",
     "reason": "considered_pass",
     "implied": 0.593,
     "estimate": 0.677
    },
    {
     "id": "test-price-w7-pass-3",
     "week": 7,
     "castId": "test-price",
     "name": "TEST Price-First Priya",
     "reason": "considered_pass",
     "implied": 0.584,
     "estimate": 0.58
    }
   ],
   "changedMindCount": 0
  },
  {
   "week": 8,
   "plays": 16,
   "passes": 7,
   "receipts": [
    {
     "slot": "Sharpest Read",
     "id": "test-captain-w8-17",
     "week": 8,
     "castId": "test-captain",
     "name": "TEST Captain Cole",
     "pick": "Static Kings",
     "legs": 1,
     "result": "Won",
     "grade": "Sound",
     "gradeScore": 90.5,
     "reviewed": true,
     "rationale": "Locked for crew reveal; grade process Monday."
    },
    {
     "slot": "Sound Loss",
     "id": "test-quiet-w8-12",
     "week": 8,
     "castId": "test-quiet",
     "name": "TEST Quiet Quinn",
     "pick": "Static Kings",
     "legs": 1,
     "result": "Lost",
     "grade": "Sound",
     "gradeScore": 82.9,
     "reviewed": true,
     "rationale": null
    },
    {
     "slot": "Honest Flawed",
     "id": "test-narrative-w8-14",
     "week": 8,
     "castId": "test-narrative",
     "name": "TEST Narrative Nate",
     "pick": "Velvet Foxes",
     "legs": 1,
     "result": "Push",
     "grade": "Flawed",
     "gradeScore": 44.7,
     "reviewed": false,
     "rationale": "Matchup feels right and recent form backs it; confidence may be story-led."
    }
   ],
   "passReceipts": [
    {
     "id": "test-absent-w8-pass-1",
     "week": 8,
     "castId": "test-absent",
     "name": "TEST Returning Rue",
     "reason": "considered_pass",
     "implied": 0.516,
     "estimate": 0.663
    },
    {
     "id": "test-chaser-w8-pass-2",
     "week": 8,
     "castId": "test-chaser",
     "name": "TEST Chaser Tina",
     "reason": "urge_pause_pass",
     "implied": 0.582,
     "estimate": null
    },
    {
     "id": "test-pass-w8-pass-3",
     "week": 8,
     "castId": "test-pass",
     "name": "TEST Pass Captain Paula",
     "reason": "considered_pass",
     "implied": 0.457,
     "estimate": 0.477
    }
   ],
   "changedMindCount": 1
  }
 ]
}

const label = (): DemoCastLabel => ({
  classLabel: DEMO_CAST_CLASS,
  isTest: true,
  isDemo: true,
  amount: null,
})

export const DEMO_CAST: DemoCastMember[] = fixture.cast.map((member) => ({
  ...member,
  ...label(),
  weeks: member.weeks.map((row) => ({ ...row, ...label() })),
}))

export const DEMO_CAST_WEEKS: DemoCastWeek[] = fixture.weeks.map((week) => ({
  ...week,
  ...label(),
  receipts: week.receipts.map((receipt) =>
    receipt === null ? null : { ...receipt, ...label() },
  ),
  passReceipts: week.passReceipts.map((receipt) => ({ ...receipt, ...label() })),
}))

/** Fixed process reaction tokens. No free text, no amounts, no profit jabs. */
export const DEMO_CAST_REACTIONS = ["Sound", "Flawed and honest", "Receipts please"] as const

/**
 * Exclusion guard for any counting surface. A record with the
 * is_test_demo class label, or isTest/isDemo true, never counts toward
 * founder counts, benchmarking pools, analytics funnels, or the
 * reviewer denominator.
 */
export function countsTowardRealTotals(record: {
  classLabel?: string
  isTest?: boolean
  isDemo?: boolean
}): boolean {
  return record.classLabel !== DEMO_CAST_CLASS && record.isTest !== true && record.isDemo !== true
}

export function cumulativeThroughWeek(member: DemoCastMember, week: number): DemoCastWeekCounts {
  const total: DemoCastWeekCounts = {
    ...label(),
    week,
    plays: 0,
    passes: 0,
    sound: 0,
    mixed: 0,
    flawed: 0,
    reviewed: 0,
  }
  for (const row of member.weeks) {
    if (row.week > week) continue
    total.plays += row.plays
    total.passes += row.passes
    total.sound += row.sound
    total.mixed += row.mixed
    total.flawed += row.flawed
    total.reviewed += row.reviewed
  }
  return total
}

export function passRuleForMethod(method: string): string {
  switch (method) {
    case "price_shopper":
      return "If my estimate does not beat the implied price by enough, I pass and log it."
    case "pass_discipline":
      return "If I considered it before start and the rule says no, the pass gets a receipt."
    case "chaser":
      return "If the urge is to get even, I pause privately and the pass counts."
    case "parlay_social":
      return "If the weakest leg is only there for the sweat, I pass the ticket."
    case "newbie_learner":
      return "If I cannot explain the price in plain words, I pass and learn."
    default:
      return "If the reason is not locked before start, I pass and log the considered play."
  }
}
