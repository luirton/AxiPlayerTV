# Graph Report - axi-player-tv  (2026-12-08)

## Corpus Check
- 94 files · ~85,057 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: (none) 2)

## Summary
- 713 nodes · 1541 edges · 43 communities (34 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 22 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- TV App Routing & Styles
- TV Home, Search & Series
- Xtream Client & EPG Parser
- Live TV & OSD Guide
- Backend Catalog & Metadata APIs
- Project Architecture & Feature Docs
- Backend Package Dependencies
- Catalog Classification & Filtering APIs
- Expo App Manifest Configuration
- TV Settings & Account Modals
- Backend Auth, EPG & Sync APIs
- IPTV Auth & Link Resolution
- M3U Ingestion & Sync Status
- Android TV & Cleartext Plugins
- TV Video Player Controls
- Backend TypeScript Configuration
- Frontend Build & Video Dependencies
- TV Layout & Sidebar Navigation
- TV Login & Playlist Accounts
- TV Movies Catalog & Filtering
- Core Expo & React Dependencies
- Frontend TypeScript Configuration
- IPTV Link Parsing & Sanitization
- Category Brand Card Component
- TV Splash & Startup Flow
- Android Adaptive Icon Background
- Neon Emblem Visual Asset
- Browser Favicon Visual Asset
- Silver Metallic Logo Asset
- Splash Icon Brand Asset
- Launch Splash Screen Graphic
- Android TV Banner Asset
- Backend Vercel Deployment Config
- Focusable D-Pad Button Component
- Android Adaptive Icon Foreground
- Android Monochrome Icon Asset
- App Launcher Icon Asset
- Backend Next.js Config
- Backend Root Layout
- NPM Package Scripts
- Expo Splash Screen Dependency
- React Runtime Dependency

## God Nodes (most connected - your core abstractions)
1. `XtreamClient` - 50 edges
2. `getSupabaseAdmin()` - 46 edges
3. `resolveProfileContext()` - 36 edges
4. `TVSettingsScreen()` - 29 edges
5. `react-native` - 25 edges
6. `TVSeriesScreen()` - 22 edges
7. `TVPlayerScreen()` - 21 edges
8. `TVLoginScreen()` - 19 edges
9. `@expo/vector-icons` - 18 edges
10. `TVMoviesScreen()` - 17 edges

## Surprising Connections (you probably didn't know these)
- `TVLayout()` --calls--> `TVSidebar()`  [EXTRACTED]
  app/(tv)/_layout.tsx → src/components/tv/TVSidebar.tsx
- `TVHomeScreen()` --calls--> `TVCategoryBrandCard()`  [EXTRACTED]
  app/(tv)/home.tsx → src/components/tv/TVCategoryBrandCard.tsx
- `TVHomeScreen()` --calls--> `TVHeader()`  [EXTRACTED]
  app/(tv)/home.tsx → src/components/tv/TVHeader.tsx
- `loadHomeData()` --calls--> `cleanCategoryName()`  [EXTRACTED]
  app/(tv)/home.tsx → src/utils/categoryFormatter.ts
- `TVMoviesScreen()` --calls--> `FocusableCard()`  [EXTRACTED]
  app/(tv)/movies.tsx → src/components/tv/FocusableCard.tsx

## Import Cycles
- 2-file cycle: `backend/src/engines/catalogClassifierEngine.ts -> backend/src/engines/metadataEngine.ts -> backend/src/engines/catalogClassifierEngine.ts`

## Hyperedges (group relationships)
- **Cloud-First Multi-Server IPTV Sync & Personal Account Architecture** — project_supabase_cloud_db, project_vercel_fluid_backend, project_xtream_m3u_services, project_login_split_screen, project_tv_settings_collections [EXTRACTED 1.00]
- **VOD Grid Discovery, Metadata Enrichment & Stream Failover Flow** — project_vod_grid_catalog, project_cinematic_details_modal, project_vod_player, project_metadata_enricher, project_iptv_versions_failover [EXTRACTED 1.00]
- **Android TV Leanback 16:9 D-Pad Shell & Neon Design System** — project_android_tv_leanback, project_dpad_focus_engine, project_tv_theme_design_system, project_tv_sidebar, project_tv_dashboard_home, project_live_tv_osd [EXTRACTED 1.00]
- **Axi Player TV Launch Brand Identity Lockup** — assets_splash_screen_splash_screen_asset, assets_splash_screen_brand_logo_emblem, assets_splash_screen_wordmark, assets_splash_screen_dark_tv_radial_backdrop [EXTRACTED 1.00]

## Communities (43 total, 9 thin omitted)

### Community 0 - "TV App Routing & Styles"
Cohesion: 0.05
Nodes (90): styles, styles, styles, CategoryItem, styles, styles, styles, KEYBOARD_KEYS (+82 more)

### Community 1 - "TV Home, Search & Series"
Cohesion: 0.05
Nodes (36): TVHomeScreen(), loadCollections(), loadHomeData(), TVKey(), TVSearchScreen(), handleKeyPress(), performSearch(), resolveServerSeriesCategoryParam() (+28 more)

### Community 2 - "Xtream Client & EPG Parser"
Cohesion: 0.09
Nodes (4): decodeBase64Text(), formatEpgTime(), parseRawEpgItem(), XtreamClient

### Community 3 - "Live TV & OSD Guide"
Cohesion: 0.09
Nodes (22): matchCategoryForChannel(), ModalActionButton(), TVLiveScreen(), handleCategorySelect(), handleChannelSelect(), initLiveTv(), loadCategoryChannels(), openChannelMenu() (+14 more)

### Community 4 - "Backend Catalog & Metadata APIs"
Cohesion: 0.16
Nodes (21): GET(), toSafeNumericId(), decodeSafeStreamId(), GET(), GET(), GET(), GET(), EnrichedMetadataResult (+13 more)

### Community 5 - "Project Architecture & Feature Docs"
Cohesion: 0.10
Nodes (25): Axi Player TV, Create by Axion, Cinematic Media Details Modal (TVMovieDetailsModal.tsx), Expo Video (ExoPlayer Native Engine), Virtual TV Keyboard & Global Search (app/(tv)/search.tsx), Live TV Module & Split OSD (live.tsx / TVLiveOSD.tsx), Panoramic Split-Screen Login (app/login.tsx), Metadata & Poster Enricher (metadataEnricher.ts / EnrichedPosterImage.tsx) (+17 more)

### Community 6 - "Backend Package Dependencies"
Cohesion: 0.09
Nodes (27): dependencies, next@^15.5.0, react@^19.1.0, react-dom@^19.1.0, @supabase/supabase-js@^2.49.0, @vercel/functions@^3.9.0, devDependencies, @types/node@^22.14.0 (+19 more)

### Community 7 - "Catalog Classification & Filtering APIs"
Cohesion: 0.13
Nodes (23): GET(), maxDuration, POST(), applyYearFilter(), GET(), QUALITY_RANK, toSafeMovieNumericId(), applyYearFilter() (+15 more)

### Community 8 - "Expo App Manifest Configuration"
Cohesion: 0.07
Nodes (26): backgroundColor, foregroundImage, adaptiveIcon, package, permissions, predictiveBackGestureEnabled, web, projectId (+18 more)

### Community 9 - "TV Settings & Account Modals"
Cohesion: 0.08
Nodes (12): formatExpirationDate(), getExpiryColor(), ListItemPlayButton(), ListItemRemoveButton(), ModalCloseButton(), ModalFilterChipButton(), ModalTabButton(), ReloadDayPillButton() (+4 more)

### Community 10 - "Backend Auth, EPG & Sync APIs"
Cohesion: 0.21
Nodes (16): DELETE(), GET(), PATCH(), GET(), GET(), GET(), maxDuration, POST() (+8 more)

### Community 11 - "IPTV Auth & Link Resolution"
Cohesion: 0.20
Nodes (18): maxDuration, POST(), formatCloudAccountRow(), POST(), parseRawIptvLink(), ResolvedIptvLink, resolveIptvLinkWithRedirects(), authenticateXtreamAccount() (+10 more)

### Community 12 - "M3U Ingestion & Sync Status"
Cohesion: 0.16
Nodes (17): GET(), maxDuration, POST(), batchUpsert(), IngestCategoryInput, IngestEpisodeInput, IngestLiveInput, IngestMovieInput (+9 more)

### Community 13 - "Android TV & Cleartext Plugins"
Cohesion: 0.11
Nodes (12): backendDir, config, { getDefaultConfig }, path, expo@~58.0.25, fs, path, {
  withAndroidManifest,
  withMainActivity,
  withDangerousMod,
  withGradleProperties,
} (+4 more)

### Community 14 - "TV Video Player Controls"
Cohesion: 0.14
Nodes (10): FocusableDialogButton(), TVPlayerCircularBtn(), TVPlayerIconButton(), TVPlayerScreen(), formatOffsetLabel(), formatTime(), handleCircularBtnPress(), handleSeekLongPress() (+2 more)

### Community 15 - "Backend TypeScript Configuration"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 16 - "Frontend Build & Video Dependencies"
Cohesion: 0.12
Nodes (17): expo-linking@~58.0.17, expo-video@~58.0.14, react-native-safe-area-context@~5.11.1, react-native-screens@~4.30.1, devDependencies, @types/react@~19.3.0, typescript@~6.0.3, @types/react (+9 more)

### Community 17 - "TV Layout & Sidebar Navigation"
Cohesion: 0.15
Nodes (8): styles, TVLayout(), MENU_ITEMS, MenuItem, SidebarItem(), SidebarItemProps, styles, TVSidebar()

### Community 18 - "TV Login & Playlist Accounts"
Cohesion: 0.17
Nodes (8): DPadTabButton(), TVLoginScreen(), finalizeAddedPlaylist(), handleLinkLogin(), handleRemoveAccount(), handleToggleAccountUnified(), handleXtreamLogin(), loadAccounts()

### Community 19 - "TV Movies Catalog & Filtering"
Cohesion: 0.27
Nodes (13): resolveServerCategoryParam(), TVMoviesScreen(), fetchFilteredMovies(), handleChangeSort(), handleClearGenres(), handleCloseDetails(), handlePlayMovie(), handleSelectAllCategories() (+5 more)

### Community 20 - "Core Expo & React Dependencies"
Cohesion: 0.13
Nodes (15): dependencies, expo-constants@~58.0.16, expo-font@~58.0.4, expo-image@~58.0.18, expo-linear-gradient@~58.0.4, expo-navigation-bar@~58.0.4, expo-router@~58.0.31, expo-status-bar@~58.0.5 (+7 more)

### Community 21 - "Frontend TypeScript Configuration"
Cohesion: 0.20
Nodes (9): expo/tsconfig.base, compilerOptions, baseUrl, ignoreDeprecations, paths, strict, exclude, extends (+1 more)

### Community 22 - "IPTV Link Parsing & Sanitization"
Cohesion: 0.33
Nodes (6): handleLinkInputChange(), handleServerUrlChange(), handleSaveNewPlaylistInSettings(), ParsedIptvLink, parseIptvLink(), sanitizeServerProtocol()

### Community 23 - "Category Brand Card Component"
Cohesion: 0.50
Nodes (4): isLightColor(), styles, TVCategoryBrandCard(), TVCategoryBrandCardProps

### Community 25 - "Android Adaptive Icon Background"
Cohesion: 0.67
Nodes (3): Android Adaptive Launcher Icon Background Layer, Solid Near-Black Square Background Canvas, Android Adaptive Icon Background Asset (android-icon-background.png)

### Community 26 - "Neon Emblem Visual Asset"
Cohesion: 0.67
Nodes (4): Cyan-to-Magenta Neon Gradient Palette, Axi Player Emblem Asset (emblem_transparent.png), Letter A + Play Arrow 3D Monogram, Incomplete Alpha Background Removal Artifacts

### Community 27 - "Browser Favicon Visual Asset"
Cohesion: 0.67
Nodes (3): AXI Player Favicon Icon, Metallic 'A' Play-Arrow Monogram, Web Application Browser Tab Favicon Asset

### Community 28 - "Silver Metallic Logo Asset"
Cohesion: 0.50
Nodes (3): Axi Player TV Media Streaming Brand Identity Concept, 3D Brushed Silver Letter A Integrated with Play Arrow Monogram, Axi Player TV Silver Metallic Logo Asset

### Community 29 - "Splash Icon Brand Asset"
Cohesion: 0.67
Nodes (4): Axi Player TV Metallic Wordmark, Dark Radial Vignette TV Brand Aesthetics, Axi 'A' Play-Arrow Metallic Monogram, Axi Player TV Splash Screen Asset

### Community 30 - "Launch Splash Screen Graphic"
Cohesion: 0.67
Nodes (3): Axi Player TV Metallic 'A' Play-Arrow Emblem, Axi Player TV Splash Screen (16:9 Launch Graphic), Axi Player TV Metallic Wordmark

### Community 31 - "Android TV Banner Asset"
Cohesion: 0.67
Nodes (3): Axi Player TV Launcher Banner, Axi Player TV Brand Wordmark, Axi Play-Arrow 'A' Metallic Monogram Logo

### Community 32 - "Backend Vercel Deployment Config"
Cohesion: 0.50
Nodes (3): fluid, regions, $schema

### Community 35 - "Android Monochrome Icon Asset"
Cohesion: 0.67
Nodes (3): Android Adaptive Monochrome Themed Icon Safe-Zone Layer, Expo Stylized Chevron Glyph (Flat Grey Silhouette), Android Monochrome Adaptive Icon Asset

### Community 39 - "NPM Package Scripts"
Cohesion: 0.67
Nodes (3): scripts, android, start

## Knowledge Gaps
- **10 isolated node(s):** `expo/tsconfig.base`, `Create by Axion`, `React Native + Expo SDK 58`, `Virtual TV Keyboard & Global Search (app/(tv)/search.tsx)`, `Supabase PostgreSQL Cloud Database (axi-player-tv-db)` (+5 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 249 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `XtreamClient` connect `Xtream Client & EPG Parser` to `TV App Routing & Styles`, `TV Settings & Account Modals`, `TV Login & Playlist Accounts`, `IPTV Link Parsing & Sanitization`?**
  _High betweenness centrality (0.062) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base`, `Create by Axion`, `React Native + Expo SDK 58` to the rest of the system?**
  _10 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `TV App Routing & Styles` be split into smaller, more focused modules?**
  _Cohesion score 0.05317872850859656 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `TV App Routing & Styles` to `Live TV & OSD Guide`, `Frontend Build & Video Dependencies`, `TV Layout & Sidebar Navigation`, `Core Expo & React Dependencies`, `Category Brand Card Component`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Should `TV Home, Search & Series` be split into smaller, more focused modules?**
  _Cohesion score 0.05451127819548872 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `Android TV & Cleartext Plugins` to `Frontend Build & Video Dependencies`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Should `Xtream Client & EPG Parser` be split into smaller, more focused modules?**
  _Cohesion score 0.09176788124156546 - nodes in this community are weakly interconnected._