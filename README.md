# Google Maps Declutter

A browser extension that toggles saved places (Favorites, Want to Visit, Starred, etc.) on Google Maps with one click. No more cluttered maps.

![Maps Declutter](icons/maps-declutter.png)

## The Problem

If you've been saving places on Google Maps for years, your map looks like this — an unreadable mess of overlapping markers:

![Before — cluttered map](screenshot-before.png)

Google provides no built-in way to hide them all at once.

## The Solution

One click and your map is clean again:

![After — clean map](screenshot-after.png)

Maps Declutter uses Google Maps' own "Hide on your map" feature to toggle all your saved lists at once. Click the icon to declutter, click it again to bring everything back.

## How It Works

The extension automates what you'd otherwise do manually for each list:

1. Opens the **Saved** panel in Google Maps
2. Finds each of your saved lists (Favorites, Want to go, Starred places, etc.)
3. Clicks the context menu on each list
4. Selects **"Hide on your map"** (or "Show on your map" to restore)
5. Closes the panel — done

## Install

### From Source (all Chromium browsers)

1. Clone or download this repository
2. Open your browser's extensions page:
   - Chrome: `chrome://extensions/`
   - Edge: `edge://extensions/`
   - Brave: `brave://extensions/`
   - Opera: `opera://extensions/`
   - Arc: `arc://extensions/`
   - Vivaldi: `vivaldi://extensions/`
3. Enable **Developer mode**
4. Click **Load unpacked** and select this folder
5. Pin the extension to your toolbar

See [INSTALL.md](INSTALL.md) for detailed instructions for each browser, including Firefox.

## Usage

1. Navigate to [Google Maps](https://www.google.com/maps)
2. Click the Maps Declutter icon in your toolbar
   - If any saved list is on the map, all of them are hidden
   - If they are all hidden already, all of them are shown

## Supported Languages

Works with the Google Maps interface in **English** and **Korean (한국어)**. Messages follow your browser's language.

Google 지도가 한국어로 표시되어 있어도 그대로 사용할 수 있습니다. 툴바 아이콘을 한 번 누르면 모두 숨기고, 다시 누르면 모두 표시합니다.

## Permissions

| Permission | Why |
|-----------|-----|
| `activeTab` | Interact with the current Google Maps tab |
| `scripting` | Inject the toggle script into Maps |
| `host_permissions` (google.com/maps) | Access the Maps page DOM to find and hide markers |

**This extension collects no data.** It runs entirely locally in your browser.

## Project Structure

```
gmaps-declutter/
  manifest.json   — Extension manifest (Manifest V3)
  background.js   — Runs on icon click, toggles the lists in the Maps page
  _locales/       — Messages (English, Korean)
  icons/          — Extension icons (16, 32, 48, 128px)
```

## Contributing

Contributions are welcome. Google Maps changes its DOM structure frequently, so marker-targeting selectors may need updates over time.

1. Fork the repo
2. Create a feature branch
3. Make your changes
4. Test on Google Maps
5. Submit a pull request

## Publishing

See [PUBLISHING.md](PUBLISHING.md) for instructions on submitting to the Chrome Web Store, Firefox Add-ons, Edge Add-ons, and Opera Addons.

## Author

Created by [Kirill Zubovsky](https://kirillzubovsky.com).

Sponsored by [Postal](https://postal.wtf) — capture notes, tasks, and ideas from anywhere.

## License

[MIT](LICENSE)
