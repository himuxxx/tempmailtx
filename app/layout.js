import "./globals.css";

export const metadata = {
  title: "tempmail — disposable inboxes",
  description: "4-provider temp mail · instant OTP & link extraction",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
