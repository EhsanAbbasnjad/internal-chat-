export default function manifest() {
  return {
    id: '/',
    name: 'Internal Chat',
    short_name: 'Chat',
    start_url: '/',
    display: 'standalone',
    background_color: '#f5e6eb',
    theme_color: '#5b172c',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
