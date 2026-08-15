import { fromZonedTime } from "date-fns-tz";
import type {
  CompetitionInput,
  Round,
  SpotStructure,
  SpotStructureRound,
} from "../../types";

export function generateRoundsBracket(competitionInput: CompetitionInput): {
  rounds: Round[];
  spotStructure: SpotStructure;
} {
  if (!competitionInput.rounds) {
    throw "Rounds must be provided in the competition input for spot structure generation";
  }

  const spotRounds: SpotStructureRound[] = [];
  const rounds: Round[] = [];

  for (const round of competitionInput.rounds) {
    const roundName =
      round.name || `Round ${competitionInput.rounds.indexOf(round) + 1}`;

    // Generate spotStructure round for this round
    const matches = [];

    for (let i = 0; i < round.matchCount; i++) {
      matches.push({
        spots: [],
        settings: [],
      });
    }

    const spotStructureRound: SpotStructureRound = {
      name: roundName,
      matchGeneratorType: "spot_filler",
      matchGeneratorData: {
        matches,
      },
    };

    spotRounds.push(spotStructureRound);

    const startDate = fromZonedTime(round.startDate, "Europe/Amsterdam");

    const endDate = new Date(
      startDate.getTime() + competitionInput.matchLength * 60000,
    );

    // Generate round for this round
    const roundConfig = {
      name: roundName,
      position: competitionInput.rounds.indexOf(round),
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      nbMatches: round.matchCount,
      qualifier: null,
      leaderboardType: "BRACKET" as const,
      config: {
        name: roundName,
        maxPlayers: 32,
        maxSpectators: 32,
        password: "",
        plugin: "",
        ...competitionInput.config,
      },
      teamLeaderboardType: "TEAM_SCORE" as const,
    };

    rounds.push(roundConfig);
  }

  return {
    spotStructure: {
      version: 1,
      rounds: spotRounds,
    },
    rounds,
  };
}
