import {
  Body,
  Button,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { fonts, palette } from "@/ui/email/palette";
import { base, type LaunchEmailProps, Note, para, SectionTitle } from "./parts";

/** `hasTeam` is accepted so the runner can hand every email the same props; this one ignores it. */
export type ScoringFixEmailProps = LaunchEmailProps;

export const SCORING_FIX_SUBJECT = "Scoring bug fixed: your college football points are back";
export const SCORING_FIX_PREHEADER =
  "A bug hid every team's college football wins on Sunday. They are all back.";

/** The words of the email. One source for the HTML and plain-text versions. */
export const SCORING_FIX_COPY = {
  intro:
    "If your score looked low on Sunday, you were right. Here is what happened and where things stand.",
  sections: [
    {
      heading: "What happened",
      bullets: [
        'Early Sunday morning (December 13), college football wins stopped counting. Every team in the league dropped by about 29 to 53 points, and the feed posted a scary "Scores update" full of minus signs.',
        "The cause was on our side, not yours. When college football moved into bowl season, ESPN changed what it sends us, and the app read every team's regular season as empty.",
      ],
    },
    {
      heading: "Where things stand",
      bullets: [
        "It is fixed. Every college football win is back and the standings are right again.",
        "Nothing was lost. Your picks, wins and playoff points were never changed, only hidden for a day.",
        "This week's matchups are scored on the corrected totals.",
        "No trades or free agent pickups were made while scores were wrong, so nothing needs to be undone.",
      ],
    },
    {
      heading: "What we changed",
      bullets: [
        "The app now asks ESPN for the regular season by name in every sport, so the same switch cannot bite basketball in March or the NFL in January.",
        "A new safety check: if a score feed ever tries to take away wins a team already earned, the app refuses the update and keeps the scores you see.",
        "League announcements: news like this now shows at the top of the Standings page and in the Feed, so you never have to guess what is going on.",
      ],
    },
  ],
  closing: "Sorry for the scare, and thanks to everyone who spoke up.",
  button: "See the standings",
  questions: { lead: "Questions?", link: "Ask in the league feed" },
} as const;

/** The closing line every one-off announcement carries. */
export const SCORING_FIX_FOOTER =
  "You're getting this one-time announcement because you have an account with Cincy's All-Sports League.";

export function ScoringFixEmail({ displayName, siteUrl }: ScoringFixEmailProps) {
  return (
    <Html lang="en">
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
        <title>{SCORING_FIX_SUBJECT}</title>
      </Head>
      <Preview>{SCORING_FIX_PREHEADER}</Preview>
      <Body style={{ ...base, backgroundColor: palette.page, padding: "24px 12px" }}>
        <Container style={{ maxWidth: "600px", width: "100%", margin: "0 auto" }}>
          {/* Type on the ink block, like the product update: no hosted image to ship. */}
          <Section
            style={{
              backgroundColor: palette.ink,
              borderRadius: "12px 12px 0 0",
              padding: "36px 24px 32px",
            }}
          >
            <Text
              style={{
                ...base,
                fontSize: "12px",
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: palette.line,
              }}
            >
              League update
            </Text>
            <Text
              style={{
                ...base,
                fontSize: "34px",
                fontWeight: 800,
                lineHeight: "40px",
                color: palette.onBrand,
                padding: "8px 0 0",
              }}
            >
              Scoring bug fixed
            </Text>
          </Section>

          <Section
            style={{
              backgroundColor: palette.card,
              borderRadius: "0 0 12px 12px",
              padding: "8px 24px 28px",
            }}
          >
            <Text style={{ ...para, paddingTop: "20px" }}>{`Hi ${displayName},`}</Text>
            <Text style={{ ...para, paddingTop: "8px" }}>{SCORING_FIX_COPY.intro}</Text>

            {SCORING_FIX_COPY.sections.map((section) => (
              <Section key={section.heading}>
                <SectionTitle>{section.heading}</SectionTitle>
                {section.bullets.map((bullet) => (
                  <Note key={bullet}>{bullet}</Note>
                ))}
              </Section>
            ))}

            <Text style={{ ...para, paddingTop: "24px" }}>{SCORING_FIX_COPY.closing}</Text>

            <Section style={{ paddingTop: "28px", textAlign: "center" }}>
              <Button
                href={siteUrl}
                style={{
                  backgroundColor: palette.brand,
                  color: palette.onBrand,
                  borderRadius: "8px",
                  padding: "14px 28px",
                  fontFamily: fonts.sans,
                  fontSize: "16px",
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                {SCORING_FIX_COPY.button}
              </Button>
            </Section>
            <Text
              style={{
                ...base,
                fontSize: "14px",
                color: palette.muted,
                textAlign: "center",
                paddingTop: "14px",
              }}
            >
              {SCORING_FIX_COPY.questions.lead}{" "}
              <Link href={`${siteUrl}/feed`} style={{ color: palette.brand }}>
                {SCORING_FIX_COPY.questions.link}
              </Link>
            </Text>
          </Section>

          <Text
            style={{
              ...base,
              fontSize: "12px",
              lineHeight: "18px",
              color: palette.muted,
              textAlign: "center",
              padding: "16px 12px 0",
            }}
          >
            {SCORING_FIX_FOOTER}{" "}
            <Link href={siteUrl} style={{ color: palette.muted }}>
              cincysports.xyz
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
