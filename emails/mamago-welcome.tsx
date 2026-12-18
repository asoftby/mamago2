import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Html,
  Img,
  Preview,
  Section,
  Tailwind,
  Text,
} from "@react-email/components";

export interface MamagoWelcomeEmailProps {
  ctaUrl?: string;
  unsubscribeUrl?: string;
}

export const PreviewProps: MamagoWelcomeEmailProps = {
  ctaUrl: "https://mamago.by/me/plan",
  unsubscribeUrl: "https://mamago.by/u/demo-token",
};

function MamagoWelcome({
  ctaUrl = "https://mamago.by/me/plan",
  unsubscribeUrl,
}: MamagoWelcomeEmailProps) {
  const logoBaseUrl = (() => {
    try {
      return new URL(ctaUrl).origin;
    } catch {
      return "https://mamago.by";
    }
  })();
  const logoUrl = `${logoBaseUrl}/logomamago.webp`;

  return (
    <Html lang="ru">
      <Head />
      <Preview>Выберите событие в разделе «Куда пойти» и добавьте его в «Мой план».</Preview>
      <Tailwind>
        <Body
          style={{
            backgroundColor: "#f8f7f5",
            margin: "0",
            padding: "24px 8px",
            fontFamily:
              "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            color: "#1f1f1f",
          }}
        >
          <Container className="mx-auto max-w-[600px]">
            <Section
              style={{
                backgroundColor: "#f6f6f4",
                borderRadius: "22px",
                padding: "28px 16px",
              }}
            >
              <Section style={{ margin: "0 0 34px" }}>
                <table
                  role="presentation"
                  width="100%"
                  cellPadding="0"
                  cellSpacing="0"
                  style={{ borderCollapse: "collapse" }}
                >
                  <tbody>
                    <tr>
                      <td valign="top">
                        <Text
                          style={{
                            margin: "0",
                            fontSize: "26px",
                            lineHeight: "1.08",
                            fontWeight: 700,
                            color: "#111111",
                          }}
                        >
                          Привет!
                        </Text>
                      </td>
                      <td align="right" valign="top">
                        <Img
                          src={logoUrl}
                          alt="mamaGo"
                          width="112"
                          height="43"
                          style={{ display: "block" }}
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </Section>

              <Text
                style={{
                  margin: "0 0 34px",
                  fontSize: "16px",
                  lineHeight: "1.5",
                  color: "#171717",
                }}
              >
                Добро пожаловать в mamaGo! Здесь можно выбрать, куда пойти с ребёнком, и собрать семейные планы на выходные.
              </Text>

              <Section
                style={{
                  backgroundColor: "#fff1cb",
                  borderRadius: "16px",
                  padding: "22px 18px",
                  margin: "0 0 38px",
                }}
              >
                <Text
                  style={{
                    margin: "0 0 22px",
                    fontSize: "16px",
                    lineHeight: "1.4",
                    fontWeight: 500,
                    color: "#111111",
                  }}
                >
                  С чего начать
                </Text>
                <Text
                  style={{
                    margin: "0",
                    fontSize: "16px",
                    lineHeight: "1.55",
                    color: "#111111",
                  }}
                >
                  1. Откройте раздел «Куда пойти» и выберите день.
                  <br />2. Найдите событие и посмотрите время сеанса.
                  <br />3. Добавьте событие в «Мой план».
                </Text>
              </Section>

              <Text
                style={{
                  margin: "0 0 34px",
                  fontSize: "21px",
                  lineHeight: "1.45",
                  color: "#111111",
                }}
              >
                В «Моём плане» вы увидите, что запланировали на каждый день.
              </Text>

              <Text
                style={{
                  margin: "0 0 20px",
                  fontSize: "18px",
                  lineHeight: "1.4",
                  color: "#111111",
                }}
              >
                Если на событие нужен билет или предварительная запись, проверьте условия в карточке события.
              </Text>

              <Section style={{ margin: "0 0 40px" }}>
                <Button
                  href={ctaUrl}
                  style={{
                    backgroundColor: "#EF8759",
                    color: "#ffffff",
                    borderRadius: "14px",
                    fontSize: "18px",
                    fontWeight: 500,
                    textDecoration: "none",
                    textAlign: "center",
                    display: "inline-block",
                    padding: "16px 18px",
                  }}
                >
                  Открыть mamaGo
                </Button>
              </Section>

              <Text
                style={{
                  margin: "0 0 8px",
                  fontSize: "18px",
                  lineHeight: "1.2",
                  color: "#111111",
                  textDecoration: "underline",
                }}
              >
                mamaGo.by
              </Text>
              <Text
                style={{
                  margin: "0",
                  fontSize: "15px",
                  lineHeight: "1.45",
                  color: "#222222",
                }}
              >
                Персональный помощник в организации семейного отдыха и развития
              </Text>
              
              {unsubscribeUrl ? (
                <Text
                  style={{
                    margin: "16px 0 0",
                    fontSize: "13px",
                    lineHeight: "1.4",
                    color: "#9ca3af",
                  }}
                >
                  <a
                    href={unsubscribeUrl}
                    style={{
                      color: "#6b7280",
                      textDecoration: "underline",
                    }}
                  >
                    Отписаться от рассылки
                  </a>
                </Text>
              ) : null}
            </Section>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}

MamagoWelcome.PreviewProps = PreviewProps;

export default MamagoWelcome;
