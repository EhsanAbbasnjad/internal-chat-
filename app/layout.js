import './globals.css';

export const metadata = { title: 'Internal Chat', description: 'Private messaging for your organization.' };
export const viewport = { themeColor: '#5b172c', viewportFit: 'cover', interactiveWidget: 'resizes-content' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
