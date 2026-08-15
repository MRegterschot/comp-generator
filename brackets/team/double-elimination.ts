import { fromZonedTime } from "date-fns-tz";
import type {
  CompetitionInput,
  Round,
  RoundConfig,
  SpotMatch,
  SpotStructure,
  SpotStructureRound,
} from "../../types";

export function generateDoubleEliminationBracket(
  competitionInput: CompetitionInput,
): { rounds: Round[]; spotStructure: SpotStructure } {
  const numTeams =
  competitionInput.numTeams ?? competitionInput.teams?.length ?? 0;
  
  if (numTeams === 0)
    throw "Number of teams must be provided either in the competition input or as a separate field";
  
  // calculate bracket size, the bracket size is the smallest power of 2 that is greater than or equal to the number of teams
  const bracketSize = Math.pow(2, Math.ceil(Math.log2(numTeams)));

  const spotStructure = generateSpotStructure(bracketSize);
  const rounds = generateRounds(competitionInput, spotStructure);

  return {
    rounds,
    spotStructure,
  };
}

// ----------------- Spot Structure Generation ----------------

function generateSpotStructure(bracketSize: number): SpotStructure {
  const rounds: SpotStructureRound[] = [];

  // Generate the first round of the competition
  const firstRound = generateFirstRound(bracketSize);
  rounds.push(firstRound);

  // Generate upper bracket rounds and lower bracket rounds when needed
  for (let i = 1; i < Math.log2(bracketSize); i++) {
    const name =
      i === Math.log2(bracketSize) - 1
        ? "UB Final / LB Final"
        : `UB Round ${i + 1} / LB Round ${i * 2 - 1}`;

    const round: SpotStructureRound = {
      name,
      matchGeneratorType: "spot_filler",
      matchGeneratorData: {
        matches: [], // Matches will be generated based on the results of the previous rounds
      },
    };

    const upperBracketMatches = generateUpperBracketRound(bracketSize, i + 1);
    round.matchGeneratorData.matches.push(...upperBracketMatches);

    const firstLowerBracketMatches = generateFirstLowerBracketRound(
      bracketSize,
      i + 1,
    );
    round.matchGeneratorData.matches.push(...firstLowerBracketMatches);

    rounds.push(round);

    const secondLowerBracketMatches = generateSecondLowerBracketRound(
      bracketSize,
      i + 1,
    );

    const lowerName =
      i === Math.log2(bracketSize) - 1
        ? "Consolidation Final"
        : `LB Round ${i * 2}`;

    rounds.push({
      name: lowerName,
      matchGeneratorType: "spot_filler",
      matchGeneratorData: {
        matches: secondLowerBracketMatches,
      },
    });
  }

  // Generate the grand final round
  const grandFinalRound: SpotStructureRound = {
    name: "Grand Final",
    matchGeneratorType: "spot_filler",
    matchGeneratorData: {
      matches: generateGrandFinalRound(bracketSize),
    },
  };

  rounds.push(grandFinalRound);

  // For simplicity, we will only generate the first round in this example. In a complete implementation, you would generate all rounds of the double elimination bracket.
  return {
    version: 1,
    rounds,
  };
}

function generateFirstRound(bracketSize: number): SpotStructureRound {
  // For the first round generate bracketSize / 2 matches, each match will have 2 teams with opposite seeds
  const matches: SpotMatch[] = [];

  console.log(`Generating UB Round 1 with ${bracketSize / 2} matches...`);
  for (let i = 0; i < bracketSize / 2; i++) {
    const team1Seed = i + 1;
    const team2Seed = bracketSize - i;

    matches.push({
      spots: [
        { seed: team1Seed, spotType: "competition_team" },
        { seed: team2Seed, spotType: "competition_team" },
      ],
      settings: [],
    });
  }

  return {
    name: "UB Round 1",
    matchGeneratorType: "spot_filler",
    matchGeneratorData: {
      matches,
    },
  };
}

function generateUpperBracketRound(
  bracketSize: number,
  roundNumber: number,
): SpotMatch[] {
  const targetRound = roundNumber === 2 ? 0 : 2 * roundNumber - 5;
  const matchesInRound = bracketSize / Math.pow(2, roundNumber);

  const matches: SpotMatch[] = [];

  console.log(
    `Generating UB Round ${roundNumber} with ${matchesInRound} matches...`,
  );

  for (let i = 0; i < matchesInRound; i++) {
    matches.push({
      spots: [
        {
          spotType: "team_match_participant",
          roundPosition: targetRound,
          matchPosition: i * 2,
          rank: 1,
        },
        {
          spotType: "team_match_participant",
          roundPosition: targetRound,
          matchPosition: i * 2 + 1,
          rank: 1,
        },
      ],
      settings: [],
    });
  }

  return matches;
}

function generateFirstLowerBracketRound(
  bracketSize: number,
  roundNumber: number,
): SpotMatch[] {
  const targetRound = (roundNumber - 2) * 2;
  const matchesInRound = bracketSize / Math.pow(2, roundNumber);

  const matches: SpotMatch[] = [];

  console.log(
    `Generating LB Round ${roundNumber} with ${matchesInRound} matches...`,
  );

  for (let i = 0; i < matchesInRound; i++) {
    // For the first round take the 2nd placed teams from the upper bracket round and match them against each other
    const rank = roundNumber === 2 ? 2 : 1;

    matches.push({
      spots: [
        {
          spotType: "team_match_participant",
          roundPosition: targetRound,
          matchPosition: i * 2,
          rank,
        },
        {
          spotType: "team_match_participant",
          roundPosition: targetRound,
          matchPosition: i * 2 + 1,
          rank,
        },
      ],
      settings: [],
    });
  }

  return matches;
}

function generateSecondLowerBracketRound(
  bracketSize: number,
  roundNumber: number,
): SpotMatch[] {
  const targetRound = (roundNumber - 2) * 2 + 1;
  const matchesInRound = bracketSize / Math.pow(2, roundNumber);

  const matches: SpotMatch[] = [];

  console.log(
    `Generating LB Round ${roundNumber} with ${matchesInRound} matches...`,
  );

  for (let i = matchesInRound; i > 0; i--) {
    // For the second round take the losers from the upper bracket round and match them against the winners from the first lower bracket round
    matches.push({
      spots: [
        {
          spotType: "team_match_participant",
          roundPosition: targetRound,
          matchPosition: i - 1,
          rank: 2,
        },
        {
          spotType: "team_match_participant",
          roundPosition: targetRound,
          matchPosition: matchesInRound * 2 - i,
          rank: 1,
        },
      ],
      settings: [],
    });
  }

  return matches;
}

function generateGrandFinalRound(bracketSize: number): SpotMatch[] {
  console.log(`Generating Grand Final with 1 match...`);

  // Calculate the last round position for the upper bracket and lower bracket
  const lowerBracketFinalRoundPosition = (Math.log2(bracketSize) - 2) * 2 + 2;

  return [
    {
      spots: [
        {
          spotType: "team_match_participant",
          roundPosition: lowerBracketFinalRoundPosition - 1,
          matchPosition: 0,
          rank: 1,
        },
        {
          spotType: "team_match_participant",
          roundPosition: lowerBracketFinalRoundPosition,
          matchPosition: 0,
          rank: 1,
        },
      ],
      settings: [],
    },
  ];
}

// ----------------- Rounds Generation --------------------------

function generateRounds(
  competitionInput: CompetitionInput,
  spotStructure: SpotStructure,
): Round[] {
  // For every round in the spot structure we generate a round

  return spotStructure.rounds.map((spotRound, i) => {
    // For every round we add matchLength + matchGap minutes to the start date of the competition
    const competitionStartDate = fromZonedTime(
      competitionInput.startDate,
      "Europe/Amsterdam",
    );
    const minutesToAdd =
      i * (competitionInput.matchLength + (competitionInput.matchGap ?? 0));

    const matchStartDate = new Date(
      competitionStartDate.getTime() + minutesToAdd * 60000,
    );
    const matchEndDate = new Date(
      matchStartDate.getTime() + competitionInput.matchLength * 60000,
    );

    return {
      name: spotRound.name,
      position: i,
      startDate: matchStartDate.toISOString(),
      endDate: matchEndDate.toISOString(),
      nbMatches: spotRound.matchGeneratorData.matches.length,
      qualifier: null,
      leaderboardType: "BRACKET",
      config: {
        name: spotRound.name,
        maxPlayers: 32,
        maxSpectators: 32,
        password: "",
        plugin: "",
        ...getConfigForRound(spotRound.name, competitionInput),
      },
      teamLeaderboardType: "TEAM_SCORE",
    };
  });
}

function getConfigForRound(
  roundName: string,
  competitionInput: CompetitionInput,
): Pick<RoundConfig, "script" | "maps" | "pluginSettings" | "scriptSettings"> {
  // If the S_MatchInfo setting is set to a string with {round} in it, replace {round} with the round name, otherwise return the S_MatchInfo setting as is
  const matchInfoSetting = competitionInput.config.scriptSettings?.S_MatchInfo;

  if (
    typeof matchInfoSetting === "string" &&
    matchInfoSetting.includes("{round}")
  ) {
    return {
      ...competitionInput.config,
      scriptSettings: {
        ...competitionInput.config.scriptSettings,
        S_MatchInfo: matchInfoSetting.replace("{round}", roundName),
      },
    };
  }

  return competitionInput.config;
}
