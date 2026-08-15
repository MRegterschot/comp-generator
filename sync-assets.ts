import csv from "csv-parser";
import fs from "fs";

const INPUT_DIR = "./assets/input";
const OUTPUT_DIR = "./assets/output";

if (!fs.existsSync(`${INPUT_DIR}/teams.csv`)) {
  console.log("File not found");
  process.exit(1);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const DASHMAP_URL = "https://api.dashmap.live";
const DASHMAP_AUTH = process.env.DASHMAP_AUTH_TOKEN;
const NADEO_URL = "https://api.trackmania.com/api";
const NADEO_CLIENT_ID = process.env.NADEO_CLIENT_ID;
const NADEO_CLIENT_SECRET = process.env.NADEO_CLIENT_SECRET;

type Team = {
  Id: string;
  Name: string;
  LogoUrl?: string;
  Sign2x3Url?: string;
  Players: Player[];
};

type Player = {
  AccountId: string;
  Name?: string;
  PhotoUrl?: string;
};

const results: Team[] = [];

async function listImagesInDashmap() {
  if (!DASHMAP_AUTH) {
    console.warn("DASHMAP_AUTH_TOKEN not set, skipping image listing.");
    return;
  }

  const response = await fetch(`${DASHMAP_URL}/overdrive`, {
    headers: {
      Authorization: DASHMAP_AUTH,
    },
  });

  if (!response.ok) {
    console.error("Failed to list images:", await response.text());
    return;
  }

  const data: string[] = (await response.json()) as string[];

  console.log("Existing images in Dashmap:");
  data.forEach((file) => console.log(file));
}

// await listImagesInDashmap();

async function uploadImagesToDashmap() {
  if (!DASHMAP_AUTH) {
    console.warn("DASHMAP_AUTH_TOKEN not set, skipping image upload.");
    return;
  }

  const fileNamesLogos = fs.existsSync(`${INPUT_DIR}/Logo_Teams`)
    ? fs.readdirSync(`${INPUT_DIR}/Logo_Teams`)
    : [];

  const fileNamesTeamSignsDiv1 = fs.existsSync(
    `${INPUT_DIR}/Team_Sign_2_3/Div1`,
  )
    ? fs.readdirSync(`${INPUT_DIR}/Team_Sign_2_3/Div1`)
    : [];

  const fileNamesTeamSignsDiv2 = fs.existsSync(
    `${INPUT_DIR}/Team_Sign_2_3/Div2`,
  )
    ? fs.readdirSync(`${INPUT_DIR}/Team_Sign_2_3/Div2`)
    : [];
  const files: {
    name: string;
    file: any;
  }[] = [];

  fileNamesLogos.forEach((file) => {
    files.push({
      name: file,
      file: fs.readFileSync(`${INPUT_DIR}/Logo_Teams/${file}`),
    });
  });

  fileNamesTeamSignsDiv1.forEach((file) => {
    files.push({
      name: `Div1-${file}`,
      file: fs.readFileSync(`${INPUT_DIR}/Team_Sign_2_3/Div1/${file}`),
    });
  });

  fileNamesTeamSignsDiv2.forEach((file) => {
    files.push({
      name: `Div2-${file}`,
      file: fs.readFileSync(`${INPUT_DIR}/Team_Sign_2_3/Div2/${file}`),
    });
  });

  console.log(`Uploading ${files.length} new files to Dashmap...`);

  // Split to chunks of 10
  const chunkSize = 10;
  for (let i = 0; i < files.length; i += chunkSize) {
    const chunk = files.slice(i, i + chunkSize);

    const formData = new FormData();

    chunk.forEach((file) => {
      const blob = new Blob([file.file], { type: "application/octet-stream" });
      formData.append(file.name, blob, file.name);
    });

    const response = await fetch(DASHMAP_URL, {
      method: "PUT",
      headers: {
        Authorization: DASHMAP_AUTH,
      },
      body: formData,
    });

    if (!response.ok) {
      console.error("Failed to upload images:", await response.text());
    } else {
      console.log(await response.text());
    }
  }

  console.log("Image upload complete.");
}

await uploadImagesToDashmap();

function getDashmapUrl(logo: string): string {
  return `https://download.dashmap.live/overdrive/${logo}`;
}

async function checkAccountNames(
  accounts: { accountId: string; name: string }[],
) {
  if (!NADEO_CLIENT_ID || !NADEO_CLIENT_SECRET) {
    console.warn(
      "NADEO_CLIENT_ID or NADEO_CLIENT_SECRET not set, skipping account name check.",
    );
    return;
  }

  const tokenResponse = await fetch(`${NADEO_URL}/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: `grant_type=client_credentials&client_id=${encodeURIComponent(
      NADEO_CLIENT_ID,
    )}&client_secret=${encodeURIComponent(NADEO_CLIENT_SECRET)}`,
  });

  if (!tokenResponse.ok) {
    console.error("Failed to obtain access token:", await tokenResponse.text());
    return;
  }

  const tokenData = (await tokenResponse.json()) as {
    access_token: string;
  };

  const token = tokenData.access_token;

  if (!token) {
    console.warn("NADEO_TOKEN not set, skipping account name check.");
    return;
  }

  const accountIds = accounts.map((account) => account.accountId);

  // Check if there are duplicate accountIds
  const uniqueAccountIds = new Set(accountIds);
  if (uniqueAccountIds.size !== accountIds.length) {
    const duplicates = accountIds.filter(
      (id, index) => accountIds.indexOf(id) !== index,
    );
    console.warn(
      `Duplicate account IDs found: ${[...new Set(duplicates)].join(", ")}`,
    );
  }

  // If more than 50 accountIds, split into multiple requests
  const results: Record<string, string> = {};
  for (let i = 0; i < accountIds.length; i += 50) {
    const queryParams = accountIds
      .slice(i, i + 50)
      .map((id) => `accountId[]=${encodeURIComponent(id)}`)
      .join("&");

    const response = await fetch(`${NADEO_URL}/display-names?${queryParams}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      console.error("Failed to fetch account names:", await response.text());
      return;
    }

    const data: Record<string, string> = (await response.json()) as Record<
      string,
      string
    >;

    Object.assign(results, data);
  }

  // Log accountId and displayNamej, together with the name from the csv file if it exists
  Object.entries(results).forEach(([accountId, displayName]) => {
    const csvName = accounts.find((a) => a.accountId === accountId)?.name;
    console.log(
      `Account ID: ${accountId}, Display Name: ${displayName}${
        csvName ? `, CSV Name: ${csvName}` : ""
      }`,
    );
  });
}

fs.createReadStream(`${INPUT_DIR}/teams.csv`)
  .pipe(csv())
  .on("data", (row) => {
    const team = row["team"];
    const logo = row["logo"];
    const sign = row["sign"];
    const player1Name = row["player1Name"];
    const player1AccountId = row["player1Id"];
    const player2Name = row["player2Name"];
    const player2AccountId = row["player2Id"];
    const sub1Name = row["sub1Name"];
    const sub1AccountId = row["sub1Id"];
    const sub2Name = row["sub2Name"];
    const sub2AccountId = row["sub2Id"];

    // Id can be a random string, need to be unique for each team
    let id = Math.random().toString(36).substring(2, 15);
    while (results.find((t) => t.Id === id)) {
      id = Math.random().toString(36).substring(2, 15);
    }

    const players: Player[] = [];

    if (player1AccountId) {
      players.push({
        AccountId: player1AccountId,
        Name: player1Name,
      });
    }

    if (player2AccountId) {
      players.push({
        AccountId: player2AccountId,
        Name: player2Name,
      });
    }

    if (sub1AccountId) {
      players.push({
        AccountId: sub1AccountId,
        Name: sub1Name,
      });
    }

    if (sub2AccountId) {
      players.push({
        AccountId: sub2AccountId,
        Name: sub2Name,
      });
    }

    results.push({
      Id: id,
      Name: team,
      LogoUrl: logo ? getDashmapUrl(logo) : undefined,
      Sign2x3Url: sign ? getDashmapUrl(sign) : undefined,
      Players: players,
    });
  })
  .on("end", async () => {
    await checkAccountNames(
      results.flatMap((team) =>
        team.Players.map((player) => ({
          accountId: player.AccountId,
          name: player.Name || "",
        })),
      ),
    );

    // Delete all Name properties from players
    results.forEach((team) => {
      team.Players.forEach((player) => {
        delete player.Name;
      });
    });

    fs.writeFileSync(
      `${OUTPUT_DIR}/teams.json`,
      JSON.stringify(results, null, 2),
    );

    console.log("CSV file successfully processed and JSON file created.");
  });
