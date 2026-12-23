import "./globals.css";

export const metadata = {
  title: "tempmail — disposable inboxes",
  description: "multi-provider temp mail · otp & link extraction",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
