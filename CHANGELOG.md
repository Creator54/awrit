# Changelog

## [2.7.0](https://github.com/Creator54/lumek/compare/v2.6.0...v2.7.0) (2026-12-26)


### Features

* **browser:** add download registry, closed-tab reopen, and settings IPC ([d64ae71](https://github.com/Creator54/lumek/commit/d64ae71098905c96e63918f9493002f837ec02b7))
* **cli:** load visualization guidance on demand via context --visualize ([842d720](https://github.com/Creator54/lumek/commit/842d720fdacc4fa5a23df764a96d31db5df60d9d))
* **context:** align visual explanations with --browsing mode ([d098f35](https://github.com/Creator54/lumek/commit/d098f35864544c30ed0076e9cd6430476a9c83f6))
* **design:** polish overlay bar, Ask toggle, sent state and copy ([5eca6b3](https://github.com/Creator54/lumek/commit/5eca6b39fd887ad0d08848446c5df97edeb330e9))
* **pages:** add grouped recovery icons and icon+verb buttons ([e2f3a9a](https://github.com/Creator54/lumek/commit/e2f3a9ae6eefb38b8770bc2ad0055d854c809ee6))
* **settings:** expose deduplicated primary shortcut list from session IPC ([c85dfba](https://github.com/Creator54/lumek/commit/c85dfba87c26a9f058ffbff28fcbab58fb61abd0))
* **settings:** validate and live-reload all settings across panes and Android ([4c79512](https://github.com/Creator54/lumek/commit/4c79512633c808bbc59d019759743948aa74974e))
* **skills:** bundle Anatomy visualization kit ([aa16454](https://github.com/Creator54/lumek/commit/aa1645446da41b215160747fe6a70f6d3bb51b88))
* **start:** sync engine pill clicks back to settings from canonical start.html ([3939147](https://github.com/Creator54/lumek/commit/3939147d8e151eb7ac7464c54d1152480fee1f7f))
* **toolbar:** add Arc-style command bar with tabs, history, downloads, and settings ([d27e248](https://github.com/Creator54/lumek/commit/d27e2484e49a85ab0f20054694609922c19715e8))
* **toolbar:** add reopen feedback, History/tablist arrow nav, and listener cleanup ([e1ab6b6](https://github.com/Creator54/lumek/commit/e1ab6b6c0a8981de1201773fbe9a55df51b738e8))
* **toolbar:** add Settings key capture, remap picker, clear confirm, and zero-shift footer ([aa542df](https://github.com/Creator54/lumek/commit/aa542df73fd0b2c8bf6098954f50104cd408f0f8))
* **toolbar:** cycle views with Tab/Shift+Tab, add downloads keys and settings UX ([72cbb67](https://github.com/Creator54/lumek/commit/72cbb671860758e672ff34aa6d1e07f1a7b52083))
* **toolbar:** expose all runtime settings with live sync, draft preservation, and key remaps ([647b026](https://github.com/Creator54/lumek/commit/647b0264f95beeb504b42e515563e482af24277f))
* **toolbar:** show tooltips on focus-visible with 200ms delay ([fba4870](https://github.com/Creator54/lumek/commit/fba48707b5f670ba6ac19e2d6530133590819e59))


### Fixes

* **android:** reject bad launch args and label device controls ([dcdc04b](https://github.com/Creator54/lumek/commit/dcdc04bce4b393972a26260de6692df1ae1ba244))
* **capture:** preserve TUIOS_PANE_ID instead of overriding with Kitty discovery ([1566552](https://github.com/Creator54/lumek/commit/15665526847019318c0cd8161271748382183a85))
* **cli:** honor explicit modes and clarify errors and help ([5133190](https://github.com/Creator54/lumek/commit/5133190416e4c68918404a8db76a3a59d6f9a67a))
* **cli:** resolve kitty context, preserve TUIOS IDs, validate flags, detect hooks ([7b241ab](https://github.com/Creator54/lumek/commit/7b241abf6f1b51130228956f2c92fc52c7884e08))
* **design:** select named SVG data-part groups and show their labels ([fb6e310](https://github.com/Creator54/lumek/commit/fb6e310d114f8bd7c40af8ca1fb0cfc068c64691))
* **downloads,session,tabs:** isolate per-session stores, guard paths/frames, fix tab teardown ([af13d8f](https://github.com/Creator54/lumek/commit/af13d8fede3d8a6ae3f787c950c541d23d4e9fb2))
* **gpu:** pick XWayland before Electron starts ([02efd54](https://github.com/Creator54/lumek/commit/02efd54adcb5bac68d5fcc2bf5e7a43c9e48f0ed))
* **kitty:** probe Linux abstract unix sockets and align E2E harness ([baf0c04](https://github.com/Creator54/lumek/commit/baf0c040a35660e852c615ec49f39b8af7030722))
* **owner:** log viewer selection and startup failures ([889ac85](https://github.com/Creator54/lumek/commit/889ac8591a78259c49d18475114780c250c24ce3))
* **pages:** follow terminal scheme on error pages and tidy start page ([a86ba6e](https://github.com/Creator54/lumek/commit/a86ba6eb8167dda4411578bdf14fafa50f3d5642))
* **paint,scroll:** avoid duplicate blank-page cover upload and harden root scrollbar ([460122a](https://github.com/Creator54/lumek/commit/460122a577ffe54c91109817f0f622ea7f0d8bd0))
* **permissions:** keep early prompts and do not save dismissals ([f052114](https://github.com/Creator54/lumek/commit/f0521147e2d6408d23dfe908eadb70ffb152379f))
* **preview:** replace breathing edge glow with a static border ([080d1d3](https://github.com/Creator54/lumek/commit/080d1d32f003e9a81ee700a83a5bf945bb14d4b9))
* **render,scroll:** remove palette opacity fade and coalesce root scrollbar without fade storm ([1588a10](https://github.com/Creator54/lumek/commit/1588a10b9e56b212f6ca042a6dad0a2b80ac47ab))
* **settings,scroll:** polish leader hint, remap tooltips, caret replace, and nested scrollbar ([9ce0b6f](https://github.com/Creator54/lumek/commit/9ce0b6f92bb3b23a9901258a9d5aa6f786a0da6f))
* **settings:** simpler two-column layout, consistent key names, Escape goes back ([3f3748f](https://github.com/Creator54/lumek/commit/3f3748f1b29c35aac565e2d5cad4e5346e3893a5))
* **setup,tests:** deduplicate selectOneHelper and isolate TTY tests ([cbae32a](https://github.com/Creator54/lumek/commit/cbae32aac3c5d300c6bfc17fc200217fa59e1a53))
* **start:** center search engine pills under search bar ([e0dfb70](https://github.com/Creator54/lumek/commit/e0dfb701a9cf5e3fc832d00f4514bf88375df3e2))
* **start:** handle colon searches and case-insensitive URI schemes safely ([c24a70a](https://github.com/Creator54/lumek/commit/c24a70ae48afbb465f5a62c15273755f2d75d425))
* **start:** handle localhost and loopback ports before URI scheme check ([c65f2c9](https://github.com/Creator54/lumek/commit/c65f2c9e57fa4dc850383f55deb8da4bdab8ec9f))
* **start:** sync search engine setting live into open and new start pages ([e48923b](https://github.com/Creator54/lumek/commit/e48923b81e6639db87d3ba1d3f057445cb8b21c2))
* **tabs:** stop closed Android streams, close stale overlays, guard background updates ([62ab416](https://github.com/Creator54/lumek/commit/62ab416ed2831e69369b8fbf20dc1ea427af74b8))
* **tool:** accept bare hosts and explain errors and key-press fallback ([c719ad5](https://github.com/Creator54/lumek/commit/c719ad5609d7d0bddaa3ac87482a404a4757f31d))
* **toolbar,input:** scroll panel selection into view, wrap header, and forward key-help wheel ([fa39a91](https://github.com/Creator54/lumek/commit/fa39a91a95cec089065d146e6294f06cf361db02))
* **toolbar,session:** isolate panel query, allow data: URLs, format keys, and fix sandbox regressions ([1fd82db](https://github.com/Creator54/lumek/commit/1fd82dbd28d74cd321909482f2afb63c08daf753))
* **toolbar,shortcuts:** group reopenClosedTab, reuse shortcutKeyText, add indeterminate bar ([f38fb59](https://github.com/Creator54/lumek/commit/f38fb59daa3e4b1db78ba4fc61d033a23549f173))
* **toolbar,shortcuts:** polish scrollbars, remaps, capture, and sync ([165b085](https://github.com/Creator54/lumek/commit/165b085e02d12bf7c11bcf75aff00c10938a1916))
* **toolbar:** anchor fixed-size omnibox, reconcile downloads, harden data URLs and ARIA ([0d38f09](https://github.com/Creator54/lumek/commit/0d38f09ef9b7731b2fc1c85dc609b56432cfc59e))
* **toolbar:** handle panel keys, wheel scroll, search filter, sender guard, and empty new-tab URL ([071a951](https://github.com/Creator54/lumek/commit/071a95155ccd00b2725101dd5f67b3263e3d1c83))
* **toolbar:** harden Find narrow wrap, live status, and Settings blur-save races ([359cca2](https://github.com/Creator54/lumek/commit/359cca2019c93320634abd44808417ecbab69cc3))
* **toolbar:** readable light theme and matching dark design mode ([7a5452c](https://github.com/Creator54/lumek/commit/7a5452ccfc85680d601c0f1da23cb3287dd9b278))
* **toolbar:** recenter omnibox and tighten fixed height to 360px ([1066de7](https://github.com/Creator54/lumek/commit/1066de7c726f37b23112222cc08813ea1422dbf1))
* **toolbar:** redesign Settings with site-info controls and align Find bar theme ([2cca950](https://github.com/Creator54/lumek/commit/2cca95009eaa4f2651aa8f2458c198dca0207041))
* **toolbar:** show settings save status inline without layout shift ([d89b212](https://github.com/Creator54/lumek/commit/d89b212b6ca3ab7cd41661e91138d8d6041d8ce8))
* **toolbar:** unify settings, shortcut names, focus styles and zoom limit ([d9b5e60](https://github.com/Creator54/lumek/commit/d9b5e602903732b3d148363423bc84214aa72ac8))
* **tool:** normalize DOM arrow keys without prototype lookup ([9258113](https://github.com/Creator54/lumek/commit/92581137cbc548d3eafbe1c22f7047f290027b20))
* **viewer:** skip crash recovery once the window is destroyed ([cea75d1](https://github.com/Creator54/lumek/commit/cea75d10fea7689d018ac30ccb6e7c5ed66c751b))


### Performance

* **paint:** skip idle transparent overlays, reuse loaded page frame, batch composites ([72ad254](https://github.com/Creator54/lumek/commit/72ad2549778db6e925995ca8679bfc6a99b2c8b4))

## [2.6.0](https://github.com/Creator54/awrit/compare/v2.5.0...v2.6.0) (2026-12-20)


### Features

* **context:** tell agents to use awrit, not adb, for device screenshots and input ([29fe8a5](https://github.com/Creator54/awrit/commit/29fe8a54370dc12607c0d2fa6f1901d1706f4681))


### Fixes

* **adb:** trim podman warnings from device list error ([af66c9b](https://github.com/Creator54/awrit/commit/af66c9b58b5ea0e8584eda27836ac146c1e8e195))
* **capture:** use currentSourceWindowId for TUIOS pane scoping ([de5e995](https://github.com/Creator54/awrit/commit/de5e99573c0b4404ec41a59394f8b5681896ab3d))
* **tuios:** propagate TUIOS_PANE_ID as sourceWindowId for status, show, and tool calls ([1b2bfc5](https://github.com/Creator54/awrit/commit/1b2bfc573093322cde9799ff06dabf218c8ab5a2))

## [2.5.0](https://github.com/Creator54/awrit/compare/v2.4.0...v2.5.0) (2026-12-19)


### Features

* add error pages for network failures and renderer crashes ([d21eaab](https://github.com/Creator54/awrit/commit/d21eaab38eef0cc8ad1afbd774bd38419d8aeb61))
* add link hover and navigation status indicator ([ab15697](https://github.com/Creator54/awrit/commit/ab15697bad1d61aea515778c18490150717e1ce1))
* add toggleDevTools command (F12/Ctrl+Shift+I) ([312f6ad](https://github.com/Creator54/awrit/commit/312f6ad560160bb24fe613b47c9cac64bff080aa))
* add vim-style keyboard navigation ([c4145bd](https://github.com/Creator54/awrit/commit/c4145bd63f31d1733c8e27d50b682ff165b1755e))
* Alt+ zoom with per-origin persistence ([81986f5](https://github.com/Creator54/awrit/commit/81986f5adff65977b09da3c2fc4446a4130f21ca))
* **android:** --cold on device create skips the quickboot snapshot (stopped device 2.7 GB -&gt; 0.5 GB) ([a9fe85f](https://github.com/Creator54/awrit/commit/a9fe85f672d5b8c549125e7cd97a10798a1d12ba))
* **android:** --image=aosp as shorthand for the minimal local image ([cab1e2e](https://github.com/Creator54/awrit/commit/cab1e2ef71c34d6bef4daa43cf130a3b094af182))
* **android:** --ram MB on device create sets guest RAM for the minimal image ([7d890c4](https://github.com/Creator54/awrit/commit/7d890c453668c48b53ff2a6ab37ef9cf101e6d7d))
* **android:** auto-size vertical Kitty splits to phone height and fix focused-tab discovery ([60e67db](https://github.com/Creator54/awrit/commit/60e67dbeb8425bafae0aa786d713760107ced0bc))
* **android:** build the minimal image from dl.google.com (SHA-1 checked) instead of the 12 GB budtmo pull; first start 268 s -&gt; 182 s ([bd505e3](https://github.com/Creator54/awrit/commit/bd505e3ebd06bfa04a05bca0dd8e47c3a15126f1))
* **android:** device create defaults to the minimal AOSP image; Google APIs via --api ([8dd4eab](https://github.com/Creator54/awrit/commit/8dd4eabe16d1e3c88ac812f99bb3ba4feb136e19))
* **android:** disable unused stock apps in the minimal image on first boot ([cc28db2](https://github.com/Creator54/awrit/commit/cc28db201073b86d0ce1e1726872b8c9872a8ce8))
* **android:** explain the one-time image build on first start ([ddc3968](https://github.com/Creator54/awrit/commit/ddc3968f836cf8d4247406b2373d9638babca463))
* **android:** keep device awake, fix H.264 flush, raise sharpness defaults, harden device list ([2201f80](https://github.com/Creator54/awrit/commit/2201f800c77029f9e14b8f602a2a6a74ed25eea7))
* **android:** minimal headless AOSP image, built on first start; wait for boot_completed ([e1b48ca](https://github.com/Creator54/awrit/commit/e1b48ca3368b3d49a5f3fc2e58fca2edfc1aa31e))
* **android:** pointer and text cursor over tappable elements in the viewer ([7ca28f7](https://github.com/Creator54/awrit/commit/7ca28f769c909013de786d0d4adb5d4162dd3aaa))
* **android:** turn off window animations in the minimal image on first boot ([5ccf932](https://github.com/Creator54/awrit/commit/5ccf932ac38fab8a5099372f8a4659e66402fe81))
* automatically break LLM agent input lockouts on terminal focus ([a382129](https://github.com/Creator54/awrit/commit/a38212967c302c74d14da470193c79e01233841c))
* **context,setup:** inject compact live viewer/terminal/ADB state via SessionStart hooks ([e6d3817](https://github.com/Creator54/awrit/commit/e6d38171a40ea6383e9aed31099dd94aa972e583))
* double and triple-click text selection support ([dbd384e](https://github.com/Creator54/awrit/commit/dbd384e933d17a609fe8c3f76076d453cc792db3))
* enable JS-animated auto-hiding overlay scrollbars and update nix dep hash ([784c2e2](https://github.com/Creator54/awrit/commit/784c2e26674a907b914cdce7f9ea619e35107dd0))
* **error-pages:** add go back, retry, and open in browser actions to error pages ([780027f](https://github.com/Creator54/awrit/commit/780027fba020f97c749e2321c880ff68ef00c2b2))
* **flake:** add flake.nix for nix profile install/uninstall ([952c962](https://github.com/Creator54/awrit/commit/952c962188fde56d1ce91a4d60f12abf96be76f7))
* force dark mode + reduce paint suppression to 200ms ([680fe8e](https://github.com/Creator54/awrit/commit/680fe8ee39a97bc48490426bb750f9ec22576e9f))
* implement find in page UI and functionality ([012f354](https://github.com/Creator54/awrit/commit/012f3543c79c8926dbe182fb3a798f1fa31ef222))
* implement system browser OAuth and enhance anti-detection ([6774ca0](https://github.com/Creator54/awrit/commit/6774ca0b4f82b957b990ee3dbf26e3894333568d))
* implement transparent app-centric auth bridge ([6cbd7fa](https://github.com/Creator54/awrit/commit/6cbd7fae417d9d5146f2ba41c85929a61d390889))
* improve URL resolution and search responsiveness ([d745168](https://github.com/Creator54/awrit/commit/d7451688e37542f053080786cfd57b451ac1ecfc))
* **input:** change global find shortcut from ctrl+f to alt+/ ([971633e](https://github.com/Creator54/awrit/commit/971633efcac012af74f2e32cc245f593624a406c))
* **input:** implement 2-finger horizontal scroll navigation ([e5ddffe](https://github.com/Creator54/awrit/commit/e5ddffe7afa2b0a77478597184b096c75a9623da))
* **kitty:** Alt+D reviews the focused TUIOS pane in a popup over it ([fc4c87d](https://github.com/Creator54/awrit/commit/fc4c87d716dcdbd4dc51a49b377c1e05a3d839d3))
* lazy load toolbar and support urlBar.defaultVisible config ([4290da9](https://github.com/Creator54/awrit/commit/4290da9f861ee348b8ca3e177e4deeb3f3160942))
* move logs to standard data directory (~/.local/share/awrit) ([5e115dd](https://github.com/Creator54/awrit/commit/5e115dd6e249efad8b1847e70a34b2ad97a5a4dd))
* **nav:** native navigation overlay and terminal security hardening ([6b880ed](https://github.com/Creator54/awrit/commit/6b880ed6ded55007da968505ccc4c7b9cbd4f96b))
* **omnibox:** align UI with Zen browser and sync search engine ([9009687](https://github.com/Creator54/awrit/commit/90096870926e0af6454dde1cfefdec6ec596b31f))
* **omnibox:** intelligent suggestions, keyboard navigation, and Zen-inspired UI ([4c8291f](https://github.com/Creator54/awrit/commit/4c8291fd32c1fc117b5259c26ebd382cc02780dd))
* optimize memory and rendering while ensuring stability ([ac77a00](https://github.com/Creator54/awrit/commit/ac77a00b1d319d1f29d2551ca662c7712999d9ee))
* **plugin:** Claude chat plugin and awrit skill ([6fb13cd](https://github.com/Creator54/awrit/commit/6fb13cdf942677bea091ec803ec09b206dc47d36))
* **preview:** Bezier agent cursor, fading trail, and H.264 canvas framing ([f5e0056](https://github.com/Creator54/awrit/commit/f5e00561c008a13637f72ff538bccdc08b059e05))
* rebind copy/paste and quit shortcuts ([eed1489](https://github.com/Creator54/awrit/commit/eed14894d85649a9bc282caa027f087d7df2ccee))
* **security:** implement interactive site permission prompts and omnibox controls ([b0d2ea9](https://github.com/Creator54/awrit/commit/b0d2ea9959edd863ed13403af0fa2817c639d18c))
* **shader:** add opt-in CPU post-processing bitmap shaders ([388d7a5](https://github.com/Creator54/awrit/commit/388d7a545529c5e43fca4edf096a93080739c9d2))
* shared browser owner, agent tools, design mode, Android and remote ([0cda34f](https://github.com/Creator54/awrit/commit/0cda34f54e0b1a8d027e6590b5c5cfd39cf17120))
* **start:** local instant start page with provider switcher and search engines ([4fc8e7f](https://github.com/Creator54/awrit/commit/4fc8e7f028706aaf7f73c6177c48c2feeeb33433))
* support standard terminal copy shortcuts and improve stability ([0e183f4](https://github.com/Creator54/awrit/commit/0e183f4840b020bfeaf77d5e370318a549ad4ccd))
* **terminal:** optimize resize performance and fix blank repaint artifacts ([bd59a18](https://github.com/Creator54/awrit/commit/bd59a18d6dc39b627aaad323952d074319756968))
* **tty:** add placement replacement helper for Kitty graphics ([fb04e66](https://github.com/Creator54/awrit/commit/fb04e66fbf160015e13f5afa733e9c58e374334c))
* **tuios,terminal:** launch TUIOS splits, handle TERM=dumb PTY, guard UID 0, route view --help ([f1011f1](https://github.com/Creator54/awrit/commit/f1011f1c69855810244e5fdfe0c3c143c1d06161))
* **ui:** add --no-url-bar flag for minimalist startup ([1149601](https://github.com/Creator54/awrit/commit/1149601668dd010c50537b15737348f7ec45f3ac))
* **ui:** URL bar toggling and layout engine fixes ([6f7e7d4](https://github.com/Creator54/awrit/commit/6f7e7d458ff8485e7cd9123c5f4f6fd9ab6f255a))
* universal auth bridge with multi-platform deep-linking ([fb11514](https://github.com/Creator54/awrit/commit/fb11514b4f3da1ea6827a2947139beb5d19a1ed1))
* use native OS clipboard binaries for copy/paste ([4fa9a4c](https://github.com/Creator54/awrit/commit/4fa9a4cdd06fe39169d18b8815614feea75768c6))
* website click-to-copy support ([6f6d1ba](https://github.com/Creator54/awrit/commit/6f6d1baff98f6880ce36b104a60303b1847fb027))
* **windows:** integrate zoom persistence, IPC bridge handlers, and build version hashing ([8090e00](https://github.com/Creator54/awrit/commit/8090e00f3a12e8d2b8ea397c1bc898b24465bfa9))


### Fixes

* allow Google login in embedded browser ([2de107c](https://github.com/Creator54/awrit/commit/2de107c54efd3bece567c141567d8f9f312d2977))
* **android:** build with the clean authfile so stale Docker Hub credentials do not break the first-start build; keep the WebView shell enabled ([e98fdac](https://github.com/Creator54/awrit/commit/e98fdacebdc014349f0e87c46b709875e41ab452))
* **android:** install run.sh's stop trap as its first line ([7da9eb2](https://github.com/Creator54/awrit/commit/7da9eb24756cfadd8031a2f7b19938bef994d360))
* **android:** install run.sh's stop trap before startup and retry a failed snapshot load only once ([c74892d](https://github.com/Creator54/awrit/commit/c74892d69d1956536fb38c90bcc3915907081b73))
* **android:** keep minimal AOSP guest display awake during agent runs ([a17d5dc](https://github.com/Creator54/awrit/commit/a17d5dc52f1b1a578247385248251becabab9cd9))
* **android:** recover from a damaged quickboot snapshot in one start instead of crashing on every restart ([2e0f6a4](https://github.com/Creator54/awrit/commit/2e0f6a4d34f7f0aa99c049975bcef5117c33eff8))
* **android:** remove the 12 GB SDK base after the first-start build when the build pulled it ([3d246aa](https://github.com/Creator54/awrit/commit/3d246aadc89a2521d069e1a8040f8f3784fdf5b0))
* **android:** remove the build-stage image after the first-start build (-4 GB on disk) ([7a45cbb](https://github.com/Creator54/awrit/commit/7a45cbba7d45c1418e3f2fea89f7f66fe4488334))
* **android:** scale RAM guard, extend quickboot stop timeout, and polish device lifecycle ([29db3e4](https://github.com/Creator54/awrit/commit/29db3e428fbbcea2136bb5e7b57eb79c82a73fc1))
* **android:** start the adb server once in run.sh so first-boot debloat does not lose the race ([bd791d5](https://github.com/Creator54/awrit/commit/bd791d59fe928218c57c9d7c6c600387bc1f0999))
* **android:** write the emulator's final data size so the first restart loads the snapshot (19s -&gt; 5.5s) ([a500f13](https://github.com/Creator54/awrit/commit/a500f134c8eca3ca04c51b0407f3a46fab09507a))
* change help shortcut to Alt+H to allow typing '?' into websites and update UI ([867013b](https://github.com/Creator54/awrit/commit/867013bc1d26940b9e3d28158fb8f840941a7ede))
* coordinate address, Find, and shortcut overlays ([9e672c4](https://github.com/Creator54/awrit/commit/9e672c44d948e3c007b31522ff89e8ac2e34e444))
* copy from pages inside tmux or TUIOS ([2544620](https://github.com/Creator54/awrit/commit/254462099c4d81fd751f2ff140056fe28914e7e3))
* decouple Escape from Ctrl+[ and add Alt+Left/Right shortcuts ([b663690](https://github.com/Creator54/awrit/commit/b66369097673899f0336337f4c64233324c68602))
* **design:** route TUIOS pane reviews to the agent in that pane ([bdf48b3](https://github.com/Creator54/awrit/commit/bdf48b3ba4ee8c2d731ec3dead59a2c2080c3163))
* **design:** send to the only open agent; drop TUIOS pane ids from labels ([e6bd911](https://github.com/Creator54/awrit/commit/e6bd91116dcc44da0e4ce29ee37c8ab1826d6f3f))
* externalize awrit-native-rs in bundle; add uninstall to install.sh ([8f3b06e](https://github.com/Creator54/awrit/commit/8f3b06e26fc840eb0ac8202812d871bc0a60000f))
* fit Android controls in narrow panes ([63aaed1](https://github.com/Creator54/awrit/commit/63aaed1c78dccf4c20009d7acf9dba15593cdbbc))
* fit toolbar controls in small panes ([0964fae](https://github.com/Creator54/awrit/commit/0964fae99f5ab11d1dc1333d1cf8bb8bac2fae4b))
* give the omnibox more room in wide panes ([0c46025](https://github.com/Creator54/awrit/commit/0c46025223427801b3756166b941ea72df349975))
* guard Flash Killer whiteness check with isSuppressingPaint ([a2351c4](https://github.com/Creator54/awrit/commit/a2351c4b8dee17e8b095fa196c8e0dea8c947356))
* implement active mouse button tracking for drag modifiers ([06c0ca7](https://github.com/Creator54/awrit/commit/06c0ca702954de02d7636a2eee3bbdfb0f891fb7))
* implement bidirectional clipboard sharing using OSC 52 and bracketed paste ([f3dc414](https://github.com/Creator54/awrit/commit/f3dc4148a0a1aeedfd45166d0e56d330bc4a82cb))
* implement zero-latency navigation swap to eliminate white flashes ([207e982](https://github.com/Creator54/awrit/commit/207e9824258e0f6e5e7901f5f0f767851f398171))
* **input:** correct mouse modifier casing for drag and drop ([df803f8](https://github.com/Creator54/awrit/commit/df803f8c18de84f8874fa6083ae6002014953d2a))
* **input:** improve view recovery, drag setup, and omnibox scroll routing ([d649eee](https://github.com/Creator54/awrit/commit/d649eee4fcd398479b6003ec56c48ee1805d6b62))
* keep macOS owner socket paths within limit ([7badc14](https://github.com/Creator54/awrit/commit/7badc1428417627fe13ab84c94712b3046af5990))
* keep permission prompts in control ([2ec8591](https://github.com/Creator54/awrit/commit/2ec85914059cab481cadf88e19aafd7ed18fca07))
* keep review editors usable in small panes ([fe5b9bb](https://github.com/Creator54/awrit/commit/fe5b9bbf90452a601acf746bd246c3b24b6e4eac))
* keep runtime packages external in release bundle ([4352a4c](https://github.com/Creator54/awrit/commit/4352a4c5a4d519c582b476bf600b7a44292f728a))
* **keybindings:** swallow multi-key binding prefix when browser view is idle ([4477afb](https://github.com/Creator54/awrit/commit/4477afbd1049b89657a5657f7b3615a310ad56ff))
* **kittySetup,kitty:** skip relative PATH, omit redundant launcher env, respect globinclude/EROFS ([599c4ef](https://github.com/Creator54/awrit/commit/599c4ef2a077a4e8c067d941aa72f713003a9c09))
* lazy-load toolbar ([2ce94b4](https://github.com/Creator54/awrit/commit/2ce94b4b6385b26e12838858c2b6e4ff85295791))
* map Ctrl+R to page reload and prioritize reload in omnibox suggestions ([67ba191](https://github.com/Creator54/awrit/commit/67ba191d2fc996aa718852646f376bdcc29077ff))
* merge duplicate disable-features switches into single call ([acff274](https://github.com/Creator54/awrit/commit/acff274e4be0d616bc2f8fb815400927c95f2cae))
* multi-windows seems working ([1137a5b](https://github.com/Creator54/awrit/commit/1137a5bed63a4714ab18519e609b0a03fb36ff42))
* **navigation:** retry original URL on reload when error page is active ([92d96c5](https://github.com/Creator54/awrit/commit/92d96c520b34d6f8e6cf615bc6aae463adc9f706))
* **omnibox:** native z-indexed layers, terminal blackout, and reliable toggling ([7f8366c](https://github.com/Creator54/awrit/commit/7f8366c0a64e0e8c2d2bc790bc15b1fce9518489))
* open Design Mode after toolbar loads ([fed6162](https://github.com/Creator54/awrit/commit/fed61622a5fa023453cd4d753d3e2a868ac038e0))
* open Find after the toolbar finishes loading ([1fd6288](https://github.com/Creator54/awrit/commit/1fd6288b589450e1cebc599b97c26863d1626c2e))
* **owner:** do not force Vulkan on Wayland ([7b53b26](https://github.com/Creator54/awrit/commit/7b53b26c84366d1c1e01b13a9083eb0222a9fcb3))
* preserve toolbar input when exiting Design Mode ([662595a](https://github.com/Creator54/awrit/commit/662595ab4763bbcc1b7f64879c9e3b51c79c4913))
* preserve WebGL in standalone snapshots ([7aa58ee](https://github.com/Creator54/awrit/commit/7aa58ee04a9304da41b86a789e0a8b9e6106e853))
* prevent double Escape toggle by consolidating logic in global listener ([5284992](https://github.com/Creator54/awrit/commit/528499292356e142f38dcf671c7c3b3299ed358e))
* recognize IFRAME and CANVAS as inputs for pass-through mode ([6f37ca9](https://github.com/Creator54/awrit/commit/6f37ca905768e1f3380f3bfc3bd8ea71348f49d0))
* redirect all logs and native stderr to awrit.log ([3ea872f](https://github.com/Creator54/awrit/commit/3ea872f0d3ce7eb1857d7372bebe6a8531e7fc8a))
* refresh Nix dependency hashes ([176e5bb](https://github.com/Creator54/awrit/commit/176e5bb1156305fc2163f49c0e9a0d06d71765e7))
* remove auth interception placeholder, login works directly in awrit ([8e9ea7f](https://github.com/Creator54/awrit/commit/8e9ea7f31feea6e08aa93e4702f4fec861cb60c9))
* remove broken google OAuth bridge, let login render natively ([62f1170](https://github.com/Creator54/awrit/commit/62f117050a25284e3bc5ec06d286e45959066c73))
* resolve input focus issues and sync UI state at startup ([82d035c](https://github.com/Creator54/awrit/commit/82d035ccbac008b4b1671491b957fac6522d3788))
* resolve offscreen clipboard copying and modifier casing ([84d803c](https://github.com/Creator54/awrit/commit/84d803c8d8b7338f2b4f0b3be56bfb5ff12440f5))
* resolve toolbar build error and finalize progress bar UI ([b6803ad](https://github.com/Creator54/awrit/commit/b6803ad277f962aacb2e46496cb4e21c1f276400))
* resolve zero-size buffer errors and URL bar toggle visual glitches ([9101caa](https://github.com/Creator54/awrit/commit/9101caa84a60f512660e72eb32c83f0acc3188be))
* restore Ctrl+L shortcut and resolve rendering glitches ([2a99312](https://github.com/Creator54/awrit/commit/2a9931220d38d56d98cb417e7adb41d21ccb6fa8))
* route remote paste to active toolbar overlays ([49b338e](https://github.com/Creator54/awrit/commit/49b338e1765f66da7e939e0533a81e1f37693cf7))
* **runner:** read terminal colours through TUIOS ([7535e5a](https://github.com/Creator54/awrit/commit/7535e5a1e10200d30f20dfe5edfde810770966bc))
* **security:** properly consult site cache for geolocation and notifications ([cbe1de5](https://github.com/Creator54/awrit/commit/cbe1de57a3106343aa413adc34406fd388b3f21e))
* stabilize omnibox UI and resolve split-resize crashes ([ce7cd78](https://github.com/Creator54/awrit/commit/ce7cd78b966ce6b0466a8c5a77c3c06c67423a4b))
* **ui:** fix CLI flag --no-url-bar being ignored ([f3eb0a5](https://github.com/Creator54/awrit/commit/f3eb0a5deba9863a5333747a018e5e1970bd4127))
* use lowercase leftbuttondown modifiers per Electron API ([65a0295](https://github.com/Creator54/awrit/commit/65a0295a92c47584c32b0f7e5afa6348fa7242a8))
* use native paste instead of insertText for iframe compatibility ([544fa95](https://github.com/Creator54/awrit/commit/544fa95d160a5df70b7d75569020b998267aa7f1))
* use Nix for installs on NixOS ([d3a9b78](https://github.com/Creator54/awrit/commit/d3a9b78b8767f527ea433e1f1ca91c43e28af253))
* **windows:** synchronize layout node dimensions on window resize ([45fde52](https://github.com/Creator54/awrit/commit/45fde523720f9baab4357aac2c4babaa656e96c1))


### Performance

* add memory optimization flags and disable spellchecker ([a5bc62c](https://github.com/Creator54/awrit/commit/a5bc62ce264f66038ad9a4ada5a9c3ff5a1dc8f3))
* **android:** cut the empty 2.9 GB tail off the AOSP system.img (image 5.36 -&gt; 2.5 GB) ([893296c](https://github.com/Creator54/awrit/commit/893296ca2354f1598de2bbae01e3831974ef5c72))
* **android:** drop Mesa's unused LLVM/z3/dri libraries from the minimal image (2.3 -&gt; 2.1 GB) ([f498717](https://github.com/Creator54/awrit/commit/f498717aa02e1b391ca9a80103a7c26de1a83506))
* **android:** drop the emulator's Qt desktop libraries from the minimal image (5.66 -&gt; 5.36 GB) ([b42c6a3](https://github.com/Creator54/awrit/commit/b42c6a3738d8075f094ab5d1074591d76c69e6c0))
* **android:** drop the unused lavapipe/llvmpipe renderers from the minimal image (2.1 -&gt; 2.0 GB) ([6104ce0](https://github.com/Creator54/awrit/commit/6104ce0ac4dd6dba9c75029e45baa98ffa8deac7))
* **android:** drop unused qemu architectures from the minimal image (2.5 -&gt; 2.3 GB) ([be2251e](https://github.com/Creator54/awrit/commit/be2251e905deef0c9154ffef5a8a12613bda8439))
* **android:** enable quickboot snapshot, repeat starts ~30 s to ~10 s ([97c5f3d](https://github.com/Creator54/awrit/commit/97c5f3dfe4884ff8b1559814420a5620f86c3917))
* **android:** fix FFmpeg passthrough pacing, BGRA loop, paint cap, and guest cores ([e64d3c2](https://github.com/Creator54/awrit/commit/e64d3c2a10cd4933a9166f3016c7661f74b10c0d))
* **android:** honour RAM_MB so the guest keeps 2 GB instead of 4 GB ([454f6d4](https://github.com/Creator54/awrit/commit/454f6d48eb4eec0596c32bcb82928008c4071eb2))
* **android:** lower minimal AOSP default RAM/resolution and tighten guest debloat ([836a5b3](https://github.com/Creator54/awrit/commit/836a5b3f434c7683ecb3697458e22ecb1effdbf5))
* **android:** remove raw frame concat churn, bound MJPEG buffer, and stop guest screenrecord ([c73c4a2](https://github.com/Creator54/awrit/commit/c73c4a2f86df10c714327bcd5a67ba14bbceb1d7))
* **android:** resident UI dumper, ~2 s to ~80 ms per snapshot ([0692f33](https://github.com/Creator54/awrit/commit/0692f33cdefc9ce417078d5358416c8f9167f3df))
* **android:** stream raw H.264 to WebCodecs canvas with MJPEG fallback ([9c34cf8](https://github.com/Creator54/awrit/commit/9c34cf85039a66611aa8384f68282c460b5524f0))
* **android:** trim unused emulator files and Debian libs from minimal image ([138c194](https://github.com/Creator54/awrit/commit/138c194d70fadc0764459ed67e512bd2d7c2bcc9))
* **android:** use swangle_indirect renderer in the minimal image (-0.6 GB host RAM, -2 s boot); GPU env overrides ([a3b6c52](https://github.com/Creator54/awrit/commit/a3b6c52bc8caa40b4e3c20d2ee115f31e94e0f8c))
* cache navigation overlay arrow buffers ([2fa9dff](https://github.com/Creator54/awrit/commit/2fa9dff69e0800c3e1d0b4f615f6e9e24aa097dd))
* consolidate optimizations and ensure regression-free stability ([f397b37](https://github.com/Creator54/awrit/commit/f397b37698cf76e6e6adcda401b2a8d5c5bd5bd3))
* **design:** draw the cleared terminal frame without a PNG round-trip ([b2f830d](https://github.com/Creator54/awrit/commit/b2f830db4737109a65b809754cc16531a7c35fa8))
* dynamically throttle offscreen framerates (using terminal focus) ([b814007](https://github.com/Creator54/awrit/commit/b814007f69f1dd9300c53628b271d5152e149add))
* eliminate 32MB pre-fill buffer allocations on window resize ([9f6b20a](https://github.com/Creator54/awrit/commit/9f6b20a65535843b33c7a1c34261ca71dad5245d))
* implement input throttling and SIMD pass optimizations ([10c815a](https://github.com/Creator54/awrit/commit/10c815ad44cc2733b5b44b1774ba62e013c83d8c))
* **kitten:** encode the pane capture with fast zlib ([e20aa9d](https://github.com/Creator54/awrit/commit/e20aa9d00968411b083bb04751ca42a49ee6dd96))
* **launcher:** pin shell.nix to flake.lock ([cf292d9](https://github.com/Creator54/awrit/commit/cf292d9c82d8e5bca37a31eac82e6aeb93d404d7))
* **launcher:** reuse the evaluated nix shell environment ([175cb9a](https://github.com/Creator54/awrit/commit/175cb9ac5a6df6ef83bbf3aad19083f0df2d5e6d))
* limit offscreen frame rate to 30fps content / 15fps toolbar ([b68bc0e](https://github.com/Creator54/awrit/commit/b68bc0e304a33b2c5f1fd7f41b989f9828ddc7a0))
* **native:** optimize SHM writes, scratch recycling, and AVX2 bounds ([ab8d2b9](https://github.com/Creator54/awrit/commit/ab8d2b9b38b62288f359affefb4d5f70e9681788))
* optimize BGRA-&gt;RGBA conversion using dirty rects ([bdd4fcc](https://github.com/Creator54/awrit/commit/bdd4fcc156491d1ce5320a0dd2170840cc3ba072))
* optimize video playback and rendering for kitty terminal ([5eea1d8](https://github.com/Creator54/awrit/commit/5eea1d8d1eb0b41aeb7e0fb74e55f62f504a2b32))
* **owner:** keep the browser up 10 minutes after the last viewer closes ([84956df](https://github.com/Creator54/awrit/commit/84956dfe3f8c92d805fac9970c7994f168c712fc))
* **paint,tty,remote:** partial dirty-rect crops, fast paths, and frameTrace ([bad3b96](https://github.com/Creator54/awrit/commit/bad3b968d456260fcb6b4bd3c4a95a69678af4f8))
* **paint:** add credit catch-up repaint and dirty-rect SHM uploads ([3b7e651](https://github.com/Creator54/awrit/commit/3b7e65122a27d6bf44f5943128c7ec5f174d50db))
* **runner:** create the Vite dev server only for --dev ([2e5a9dd](https://github.com/Creator54/awrit/commit/2e5a9ddceea6722ae3e82492713ff669b35fc101))
* skip chrome extensions init when no extensions configured ([b764918](https://github.com/Creator54/awrit/commit/b764918096f9255191905e31cd14843337be5d32))
* **startup,bundle:** trim launch latency and split adb/registry from terminal bundle ([1e500ba](https://github.com/Creator54/awrit/commit/1e500baf420784f62f4d5b52a11c859e48443cff))
* **startup:** aggressive screen clearing and prioritized painting ([56f78d7](https://github.com/Creator54/awrit/commit/56f78d7f83899bccb40de848ab3069ca5450567e))
* switch config watcher from polling to inotify (fs.watch) ([5c7013a](https://github.com/Creator54/awrit/commit/5c7013a4269e620ce03744a7f8240ce3bfdd68f6))

## [2.4.0](https://github.com/Creator54/awrit/compare/v2.3.0...v2.4.0) (2026-12-19)


### Features

* **android:** --cold on device create skips the quickboot snapshot (stopped device 2.7 GB -&gt; 0.5 GB) ([a9fe85f](https://github.com/Creator54/awrit/commit/a9fe85f672d5b8c549125e7cd97a10798a1d12ba))
* **android:** --image=aosp as shorthand for the minimal local image ([cab1e2e](https://github.com/Creator54/awrit/commit/cab1e2ef71c34d6bef4daa43cf130a3b094af182))
* **android:** --ram MB on device create sets guest RAM for the minimal image ([7d890c4](https://github.com/Creator54/awrit/commit/7d890c453668c48b53ff2a6ab37ef9cf101e6d7d))
* **android:** auto-size vertical Kitty splits to phone height and fix focused-tab discovery ([60e67db](https://github.com/Creator54/awrit/commit/60e67dbeb8425bafae0aa786d713760107ced0bc))
* **android:** build the minimal image from dl.google.com (SHA-1 checked) instead of the 12 GB budtmo pull; first start 268 s -&gt; 182 s ([bd505e3](https://github.com/Creator54/awrit/commit/bd505e3ebd06bfa04a05bca0dd8e47c3a15126f1))
* **android:** device create defaults to the minimal AOSP image; Google APIs via --api ([8dd4eab](https://github.com/Creator54/awrit/commit/8dd4eabe16d1e3c88ac812f99bb3ba4feb136e19))
* **android:** disable unused stock apps in the minimal image on first boot ([cc28db2](https://github.com/Creator54/awrit/commit/cc28db201073b86d0ce1e1726872b8c9872a8ce8))
* **android:** explain the one-time image build on first start ([ddc3968](https://github.com/Creator54/awrit/commit/ddc3968f836cf8d4247406b2373d9638babca463))
* **android:** keep device awake, fix H.264 flush, raise sharpness defaults, harden device list ([2201f80](https://github.com/Creator54/awrit/commit/2201f800c77029f9e14b8f602a2a6a74ed25eea7))
* **android:** minimal headless AOSP image, built on first start; wait for boot_completed ([e1b48ca](https://github.com/Creator54/awrit/commit/e1b48ca3368b3d49a5f3fc2e58fca2edfc1aa31e))
* **android:** pointer and text cursor over tappable elements in the viewer ([7ca28f7](https://github.com/Creator54/awrit/commit/7ca28f769c909013de786d0d4adb5d4162dd3aaa))
* **android:** turn off window animations in the minimal image on first boot ([5ccf932](https://github.com/Creator54/awrit/commit/5ccf932ac38fab8a5099372f8a4659e66402fe81))
* **context,setup:** inject compact live viewer/terminal/ADB state via SessionStart hooks ([e6d3817](https://github.com/Creator54/awrit/commit/e6d38171a40ea6383e9aed31099dd94aa972e583))
* **omnibox:** align UI with Zen browser and sync search engine ([9009687](https://github.com/Creator54/awrit/commit/90096870926e0af6454dde1cfefdec6ec596b31f))
* **preview:** Bezier agent cursor, fading trail, and H.264 canvas framing ([f5e0056](https://github.com/Creator54/awrit/commit/f5e00561c008a13637f72ff538bccdc08b059e05))
* **start:** local instant start page with provider switcher and search engines ([4fc8e7f](https://github.com/Creator54/awrit/commit/4fc8e7f028706aaf7f73c6177c48c2feeeb33433))
* **tuios,terminal:** launch TUIOS splits, handle TERM=dumb PTY, guard UID 0, route view --help ([f1011f1](https://github.com/Creator54/awrit/commit/f1011f1c69855810244e5fdfe0c3c143c1d06161))


### Fixes

* **android:** build with the clean authfile so stale Docker Hub credentials do not break the first-start build; keep the WebView shell enabled ([e98fdac](https://github.com/Creator54/awrit/commit/e98fdacebdc014349f0e87c46b709875e41ab452))
* **android:** install run.sh's stop trap as its first line ([7da9eb2](https://github.com/Creator54/awrit/commit/7da9eb24756cfadd8031a2f7b19938bef994d360))
* **android:** install run.sh's stop trap before startup and retry a failed snapshot load only once ([c74892d](https://github.com/Creator54/awrit/commit/c74892d69d1956536fb38c90bcc3915907081b73))
* **android:** keep minimal AOSP guest display awake during agent runs ([a17d5dc](https://github.com/Creator54/awrit/commit/a17d5dc52f1b1a578247385248251becabab9cd9))
* **android:** recover from a damaged quickboot snapshot in one start instead of crashing on every restart ([2e0f6a4](https://github.com/Creator54/awrit/commit/2e0f6a4d34f7f0aa99c049975bcef5117c33eff8))
* **android:** remove the 12 GB SDK base after the first-start build when the build pulled it ([3d246aa](https://github.com/Creator54/awrit/commit/3d246aadc89a2521d069e1a8040f8f3784fdf5b0))
* **android:** remove the build-stage image after the first-start build (-4 GB on disk) ([7a45cbb](https://github.com/Creator54/awrit/commit/7a45cbba7d45c1418e3f2fea89f7f66fe4488334))
* **android:** scale RAM guard, extend quickboot stop timeout, and polish device lifecycle ([29db3e4](https://github.com/Creator54/awrit/commit/29db3e428fbbcea2136bb5e7b57eb79c82a73fc1))
* **android:** start the adb server once in run.sh so first-boot debloat does not lose the race ([bd791d5](https://github.com/Creator54/awrit/commit/bd791d59fe928218c57c9d7c6c600387bc1f0999))
* **android:** write the emulator's final data size so the first restart loads the snapshot (19s -&gt; 5.5s) ([a500f13](https://github.com/Creator54/awrit/commit/a500f134c8eca3ca04c51b0407f3a46fab09507a))
* **kittySetup,kitty:** skip relative PATH, omit redundant launcher env, respect globinclude/EROFS ([599c4ef](https://github.com/Creator54/awrit/commit/599c4ef2a077a4e8c067d941aa72f713003a9c09))


### Performance

* **android:** cut the empty 2.9 GB tail off the AOSP system.img (image 5.36 -&gt; 2.5 GB) ([893296c](https://github.com/Creator54/awrit/commit/893296ca2354f1598de2bbae01e3831974ef5c72))
* **android:** drop Mesa's unused LLVM/z3/dri libraries from the minimal image (2.3 -&gt; 2.1 GB) ([f498717](https://github.com/Creator54/awrit/commit/f498717aa02e1b391ca9a80103a7c26de1a83506))
* **android:** drop the emulator's Qt desktop libraries from the minimal image (5.66 -&gt; 5.36 GB) ([b42c6a3](https://github.com/Creator54/awrit/commit/b42c6a3738d8075f094ab5d1074591d76c69e6c0))
* **android:** drop the unused lavapipe/llvmpipe renderers from the minimal image (2.1 -&gt; 2.0 GB) ([6104ce0](https://github.com/Creator54/awrit/commit/6104ce0ac4dd6dba9c75029e45baa98ffa8deac7))
* **android:** drop unused qemu architectures from the minimal image (2.5 -&gt; 2.3 GB) ([be2251e](https://github.com/Creator54/awrit/commit/be2251e905deef0c9154ffef5a8a12613bda8439))
* **android:** enable quickboot snapshot, repeat starts ~30 s to ~10 s ([97c5f3d](https://github.com/Creator54/awrit/commit/97c5f3dfe4884ff8b1559814420a5620f86c3917))
* **android:** fix FFmpeg passthrough pacing, BGRA loop, paint cap, and guest cores ([e64d3c2](https://github.com/Creator54/awrit/commit/e64d3c2a10cd4933a9166f3016c7661f74b10c0d))
* **android:** honour RAM_MB so the guest keeps 2 GB instead of 4 GB ([454f6d4](https://github.com/Creator54/awrit/commit/454f6d48eb4eec0596c32bcb82928008c4071eb2))
* **android:** lower minimal AOSP default RAM/resolution and tighten guest debloat ([836a5b3](https://github.com/Creator54/awrit/commit/836a5b3f434c7683ecb3697458e22ecb1effdbf5))
* **android:** remove raw frame concat churn, bound MJPEG buffer, and stop guest screenrecord ([c73c4a2](https://github.com/Creator54/awrit/commit/c73c4a2f86df10c714327bcd5a67ba14bbceb1d7))
* **android:** stream raw H.264 to WebCodecs canvas with MJPEG fallback ([9c34cf8](https://github.com/Creator54/awrit/commit/9c34cf85039a66611aa8384f68282c460b5524f0))
* **android:** trim unused emulator files and Debian libs from minimal image ([138c194](https://github.com/Creator54/awrit/commit/138c194d70fadc0764459ed67e512bd2d7c2bcc9))
* **android:** use swangle_indirect renderer in the minimal image (-0.6 GB host RAM, -2 s boot); GPU env overrides ([a3b6c52](https://github.com/Creator54/awrit/commit/a3b6c52bc8caa40b4e3c20d2ee115f31e94e0f8c))
* **native:** optimize SHM writes, scratch recycling, and AVX2 bounds ([ab8d2b9](https://github.com/Creator54/awrit/commit/ab8d2b9b38b62288f359affefb4d5f70e9681788))
* **paint,tty,remote:** partial dirty-rect crops, fast paths, and frameTrace ([bad3b96](https://github.com/Creator54/awrit/commit/bad3b968d456260fcb6b4bd3c4a95a69678af4f8))
* **paint:** add credit catch-up repaint and dirty-rect SHM uploads ([3b7e651](https://github.com/Creator54/awrit/commit/3b7e65122a27d6bf44f5943128c7ec5f174d50db))
* **startup,bundle:** trim launch latency and split adb/registry from terminal bundle ([1e500ba](https://github.com/Creator54/awrit/commit/1e500baf420784f62f4d5b52a11c859e48443cff))

## [2.3.0](https://github.com/Creator54/awrit/compare/v2.2.2...v2.3.0) (2026-11-21)


### Features

* **kitty:** Alt+D reviews the focused TUIOS pane in a popup over it ([fc4c87d](https://github.com/Creator54/awrit/commit/fc4c87d716dcdbd4dc51a49b377c1e05a3d839d3))


### Fixes

* copy from pages inside tmux or TUIOS ([2544620](https://github.com/Creator54/awrit/commit/254462099c4d81fd751f2ff140056fe28914e7e3))
* **design:** route TUIOS pane reviews to the agent in that pane ([bdf48b3](https://github.com/Creator54/awrit/commit/bdf48b3ba4ee8c2d731ec3dead59a2c2080c3163))
* **design:** send to the only open agent; drop TUIOS pane ids from labels ([e6bd911](https://github.com/Creator54/awrit/commit/e6bd91116dcc44da0e4ce29ee37c8ab1826d6f3f))
* open Design Mode after toolbar loads ([fed6162](https://github.com/Creator54/awrit/commit/fed61622a5fa023453cd4d753d3e2a868ac038e0))
* **owner:** do not force Vulkan on Wayland ([7b53b26](https://github.com/Creator54/awrit/commit/7b53b26c84366d1c1e01b13a9083eb0222a9fcb3))
* **runner:** read terminal colours through TUIOS ([7535e5a](https://github.com/Creator54/awrit/commit/7535e5a1e10200d30f20dfe5edfde810770966bc))


### Performance

* **android:** resident UI dumper, ~2 s to ~80 ms per snapshot ([0692f33](https://github.com/Creator54/awrit/commit/0692f33cdefc9ce417078d5358416c8f9167f3df))
* **design:** draw the cleared terminal frame without a PNG round-trip ([b2f830d](https://github.com/Creator54/awrit/commit/b2f830db4737109a65b809754cc16531a7c35fa8))
* **kitten:** encode the pane capture with fast zlib ([e20aa9d](https://github.com/Creator54/awrit/commit/e20aa9d00968411b083bb04751ca42a49ee6dd96))
* **launcher:** pin shell.nix to flake.lock ([cf292d9](https://github.com/Creator54/awrit/commit/cf292d9c82d8e5bca37a31eac82e6aeb93d404d7))
* **launcher:** reuse the evaluated nix shell environment ([175cb9a](https://github.com/Creator54/awrit/commit/175cb9ac5a6df6ef83bbf3aad19083f0df2d5e6d))
* **owner:** keep the browser up 10 minutes after the last viewer closes ([84956df](https://github.com/Creator54/awrit/commit/84956dfe3f8c92d805fac9970c7994f168c712fc))
* **runner:** create the Vite dev server only for --dev ([2e5a9dd](https://github.com/Creator54/awrit/commit/2e5a9ddceea6722ae3e82492713ff669b35fc101))

## [2.2.2](https://github.com/Creator54/awrit/compare/v2.2.1...v2.2.2) (2026-11-19)


### Fixes

* coordinate address, Find, and shortcut overlays ([9e672c4](https://github.com/Creator54/awrit/commit/9e672c44d948e3c007b31522ff89e8ac2e34e444))
* fit Android controls in narrow panes ([63aaed1](https://github.com/Creator54/awrit/commit/63aaed1c78dccf4c20009d7acf9dba15593cdbbc))
* fit toolbar controls in small panes ([0964fae](https://github.com/Creator54/awrit/commit/0964fae99f5ab11d1dc1333d1cf8bb8bac2fae4b))
* give the omnibox more room in wide panes ([0c46025](https://github.com/Creator54/awrit/commit/0c46025223427801b3756166b941ea72df349975))
* keep macOS owner socket paths within limit ([7badc14](https://github.com/Creator54/awrit/commit/7badc1428417627fe13ab84c94712b3046af5990))
* keep permission prompts in control ([2ec8591](https://github.com/Creator54/awrit/commit/2ec85914059cab481cadf88e19aafd7ed18fca07))
* keep review editors usable in small panes ([fe5b9bb](https://github.com/Creator54/awrit/commit/fe5b9bbf90452a601acf746bd246c3b24b6e4eac))
* open Find after the toolbar finishes loading ([1fd6288](https://github.com/Creator54/awrit/commit/1fd6288b589450e1cebc599b97c26863d1626c2e))
* preserve toolbar input when exiting Design Mode ([662595a](https://github.com/Creator54/awrit/commit/662595ab4763bbcc1b7f64879c9e3b51c79c4913))
* preserve WebGL in standalone snapshots ([7aa58ee](https://github.com/Creator54/awrit/commit/7aa58ee04a9304da41b86a789e0a8b9e6106e853))
* refresh Nix dependency hashes ([176e5bb](https://github.com/Creator54/awrit/commit/176e5bb1156305fc2163f49c0e9a0d06d71765e7))
* route remote paste to active toolbar overlays ([49b338e](https://github.com/Creator54/awrit/commit/49b338e1765f66da7e939e0533a81e1f37693cf7))
* use Nix for installs on NixOS ([d3a9b78](https://github.com/Creator54/awrit/commit/d3a9b78b8767f527ea433e1f1ca91c43e28af253))

## [2.2.1](https://github.com/Creator54/awrit/compare/v2.2.0...v2.2.1) (2026-11-16)


### Fixes

* keep runtime packages external in release bundle ([4352a4c](https://github.com/Creator54/awrit/commit/4352a4c5a4d519c582b476bf600b7a44292f728a))

## [2.2.0](https://github.com/Creator54/awrit/compare/v2.1.0...v2.2.0) (2026-11-16)


### Features

* add error pages for network failures and renderer crashes ([d21eaab](https://github.com/Creator54/awrit/commit/d21eaab38eef0cc8ad1afbd774bd38419d8aeb61))
* add link hover and navigation status indicator ([ab15697](https://github.com/Creator54/awrit/commit/ab15697bad1d61aea515778c18490150717e1ce1))
* add toggleDevTools command (F12/Ctrl+Shift+I) ([312f6ad](https://github.com/Creator54/awrit/commit/312f6ad560160bb24fe613b47c9cac64bff080aa))
* add vim-style keyboard navigation ([c4145bd](https://github.com/Creator54/awrit/commit/c4145bd63f31d1733c8e27d50b682ff165b1755e))
* Alt+ zoom with per-origin persistence ([81986f5](https://github.com/Creator54/awrit/commit/81986f5adff65977b09da3c2fc4446a4130f21ca))
* automatically break LLM agent input lockouts on terminal focus ([a382129](https://github.com/Creator54/awrit/commit/a38212967c302c74d14da470193c79e01233841c))
* double and triple-click text selection support ([dbd384e](https://github.com/Creator54/awrit/commit/dbd384e933d17a609fe8c3f76076d453cc792db3))
* enable JS-animated auto-hiding overlay scrollbars and update nix dep hash ([784c2e2](https://github.com/Creator54/awrit/commit/784c2e26674a907b914cdce7f9ea619e35107dd0))
* **error-pages:** add go back, retry, and open in browser actions to error pages ([780027f](https://github.com/Creator54/awrit/commit/780027fba020f97c749e2321c880ff68ef00c2b2))
* **flake:** add flake.nix for nix profile install/uninstall ([952c962](https://github.com/Creator54/awrit/commit/952c962188fde56d1ce91a4d60f12abf96be76f7))
* force dark mode + reduce paint suppression to 200ms ([680fe8e](https://github.com/Creator54/awrit/commit/680fe8ee39a97bc48490426bb750f9ec22576e9f))
* implement find in page UI and functionality ([012f354](https://github.com/Creator54/awrit/commit/012f3543c79c8926dbe182fb3a798f1fa31ef222))
* implement system browser OAuth and enhance anti-detection ([6774ca0](https://github.com/Creator54/awrit/commit/6774ca0b4f82b957b990ee3dbf26e3894333568d))
* implement transparent app-centric auth bridge ([6cbd7fa](https://github.com/Creator54/awrit/commit/6cbd7fae417d9d5146f2ba41c85929a61d390889))
* improve URL resolution and search responsiveness ([d745168](https://github.com/Creator54/awrit/commit/d7451688e37542f053080786cfd57b451ac1ecfc))
* **input:** change global find shortcut from ctrl+f to alt+/ ([971633e](https://github.com/Creator54/awrit/commit/971633efcac012af74f2e32cc245f593624a406c))
* **input:** implement 2-finger horizontal scroll navigation ([e5ddffe](https://github.com/Creator54/awrit/commit/e5ddffe7afa2b0a77478597184b096c75a9623da))
* lazy load toolbar and support urlBar.defaultVisible config ([4290da9](https://github.com/Creator54/awrit/commit/4290da9f861ee348b8ca3e177e4deeb3f3160942))
* move logs to standard data directory (~/.local/share/awrit) ([5e115dd](https://github.com/Creator54/awrit/commit/5e115dd6e249efad8b1847e70a34b2ad97a5a4dd))
* **nav:** native navigation overlay and terminal security hardening ([6b880ed](https://github.com/Creator54/awrit/commit/6b880ed6ded55007da968505ccc4c7b9cbd4f96b))
* **omnibox:** intelligent suggestions, keyboard navigation, and Zen-inspired UI ([4c8291f](https://github.com/Creator54/awrit/commit/4c8291fd32c1fc117b5259c26ebd382cc02780dd))
* optimize memory and rendering while ensuring stability ([ac77a00](https://github.com/Creator54/awrit/commit/ac77a00b1d319d1f29d2551ca662c7712999d9ee))
* **plugin:** Claude chat plugin and awrit skill ([6fb13cd](https://github.com/Creator54/awrit/commit/6fb13cdf942677bea091ec803ec09b206dc47d36))
* rebind copy/paste and quit shortcuts ([eed1489](https://github.com/Creator54/awrit/commit/eed14894d85649a9bc282caa027f087d7df2ccee))
* **security:** implement interactive site permission prompts and omnibox controls ([b0d2ea9](https://github.com/Creator54/awrit/commit/b0d2ea9959edd863ed13403af0fa2817c639d18c))
* **shader:** add opt-in CPU post-processing bitmap shaders ([388d7a5](https://github.com/Creator54/awrit/commit/388d7a545529c5e43fca4edf096a93080739c9d2))
* shared browser owner, agent tools, design mode, Android and remote ([0cda34f](https://github.com/Creator54/awrit/commit/0cda34f54e0b1a8d027e6590b5c5cfd39cf17120))
* support standard terminal copy shortcuts and improve stability ([0e183f4](https://github.com/Creator54/awrit/commit/0e183f4840b020bfeaf77d5e370318a549ad4ccd))
* **terminal:** optimize resize performance and fix blank repaint artifacts ([bd59a18](https://github.com/Creator54/awrit/commit/bd59a18d6dc39b627aaad323952d074319756968))
* **tty:** add placement replacement helper for Kitty graphics ([fb04e66](https://github.com/Creator54/awrit/commit/fb04e66fbf160015e13f5afa733e9c58e374334c))
* **ui:** add --no-url-bar flag for minimalist startup ([1149601](https://github.com/Creator54/awrit/commit/1149601668dd010c50537b15737348f7ec45f3ac))
* **ui:** URL bar toggling and layout engine fixes ([6f7e7d4](https://github.com/Creator54/awrit/commit/6f7e7d458ff8485e7cd9123c5f4f6fd9ab6f255a))
* universal auth bridge with multi-platform deep-linking ([fb11514](https://github.com/Creator54/awrit/commit/fb11514b4f3da1ea6827a2947139beb5d19a1ed1))
* use native OS clipboard binaries for copy/paste ([4fa9a4c](https://github.com/Creator54/awrit/commit/4fa9a4cdd06fe39169d18b8815614feea75768c6))
* website click-to-copy support ([6f6d1ba](https://github.com/Creator54/awrit/commit/6f6d1baff98f6880ce36b104a60303b1847fb027))
* **windows:** integrate zoom persistence, IPC bridge handlers, and build version hashing ([8090e00](https://github.com/Creator54/awrit/commit/8090e00f3a12e8d2b8ea397c1bc898b24465bfa9))


### Fixes

* allow Google login in embedded browser ([2de107c](https://github.com/Creator54/awrit/commit/2de107c54efd3bece567c141567d8f9f312d2977))
* change help shortcut to Alt+H to allow typing '?' into websites and update UI ([867013b](https://github.com/Creator54/awrit/commit/867013bc1d26940b9e3d28158fb8f840941a7ede))
* decouple Escape from Ctrl+[ and add Alt+Left/Right shortcuts ([b663690](https://github.com/Creator54/awrit/commit/b66369097673899f0336337f4c64233324c68602))
* externalize awrit-native-rs in bundle; add uninstall to install.sh ([8f3b06e](https://github.com/Creator54/awrit/commit/8f3b06e26fc840eb0ac8202812d871bc0a60000f))
* guard Flash Killer whiteness check with isSuppressingPaint ([a2351c4](https://github.com/Creator54/awrit/commit/a2351c4b8dee17e8b095fa196c8e0dea8c947356))
* implement active mouse button tracking for drag modifiers ([06c0ca7](https://github.com/Creator54/awrit/commit/06c0ca702954de02d7636a2eee3bbdfb0f891fb7))
* implement bidirectional clipboard sharing using OSC 52 and bracketed paste ([f3dc414](https://github.com/Creator54/awrit/commit/f3dc4148a0a1aeedfd45166d0e56d330bc4a82cb))
* implement zero-latency navigation swap to eliminate white flashes ([207e982](https://github.com/Creator54/awrit/commit/207e9824258e0f6e5e7901f5f0f767851f398171))
* **input:** correct mouse modifier casing for drag and drop ([df803f8](https://github.com/Creator54/awrit/commit/df803f8c18de84f8874fa6083ae6002014953d2a))
* **input:** improve view recovery, drag setup, and omnibox scroll routing ([d649eee](https://github.com/Creator54/awrit/commit/d649eee4fcd398479b6003ec56c48ee1805d6b62))
* **keybindings:** swallow multi-key binding prefix when browser view is idle ([4477afb](https://github.com/Creator54/awrit/commit/4477afbd1049b89657a5657f7b3615a310ad56ff))
* lazy-load toolbar ([2ce94b4](https://github.com/Creator54/awrit/commit/2ce94b4b6385b26e12838858c2b6e4ff85295791))
* map Ctrl+R to page reload and prioritize reload in omnibox suggestions ([67ba191](https://github.com/Creator54/awrit/commit/67ba191d2fc996aa718852646f376bdcc29077ff))
* merge duplicate disable-features switches into single call ([acff274](https://github.com/Creator54/awrit/commit/acff274e4be0d616bc2f8fb815400927c95f2cae))
* multi-windows seems working ([1137a5b](https://github.com/Creator54/awrit/commit/1137a5bed63a4714ab18519e609b0a03fb36ff42))
* **navigation:** retry original URL on reload when error page is active ([92d96c5](https://github.com/Creator54/awrit/commit/92d96c520b34d6f8e6cf615bc6aae463adc9f706))
* **omnibox:** native z-indexed layers, terminal blackout, and reliable toggling ([7f8366c](https://github.com/Creator54/awrit/commit/7f8366c0a64e0e8c2d2bc790bc15b1fce9518489))
* prevent double Escape toggle by consolidating logic in global listener ([5284992](https://github.com/Creator54/awrit/commit/528499292356e142f38dcf671c7c3b3299ed358e))
* recognize IFRAME and CANVAS as inputs for pass-through mode ([6f37ca9](https://github.com/Creator54/awrit/commit/6f37ca905768e1f3380f3bfc3bd8ea71348f49d0))
* redirect all logs and native stderr to awrit.log ([3ea872f](https://github.com/Creator54/awrit/commit/3ea872f0d3ce7eb1857d7372bebe6a8531e7fc8a))
* remove auth interception placeholder, login works directly in awrit ([8e9ea7f](https://github.com/Creator54/awrit/commit/8e9ea7f31feea6e08aa93e4702f4fec861cb60c9))
* remove broken google OAuth bridge, let login render natively ([62f1170](https://github.com/Creator54/awrit/commit/62f117050a25284e3bc5ec06d286e45959066c73))
* resolve input focus issues and sync UI state at startup ([82d035c](https://github.com/Creator54/awrit/commit/82d035ccbac008b4b1671491b957fac6522d3788))
* resolve offscreen clipboard copying and modifier casing ([84d803c](https://github.com/Creator54/awrit/commit/84d803c8d8b7338f2b4f0b3be56bfb5ff12440f5))
* resolve toolbar build error and finalize progress bar UI ([b6803ad](https://github.com/Creator54/awrit/commit/b6803ad277f962aacb2e46496cb4e21c1f276400))
* resolve zero-size buffer errors and URL bar toggle visual glitches ([9101caa](https://github.com/Creator54/awrit/commit/9101caa84a60f512660e72eb32c83f0acc3188be))
* restore Ctrl+L shortcut and resolve rendering glitches ([2a99312](https://github.com/Creator54/awrit/commit/2a9931220d38d56d98cb417e7adb41d21ccb6fa8))
* **security:** properly consult site cache for geolocation and notifications ([cbe1de5](https://github.com/Creator54/awrit/commit/cbe1de57a3106343aa413adc34406fd388b3f21e))
* stabilize omnibox UI and resolve split-resize crashes ([ce7cd78](https://github.com/Creator54/awrit/commit/ce7cd78b966ce6b0466a8c5a77c3c06c67423a4b))
* **ui:** fix CLI flag --no-url-bar being ignored ([f3eb0a5](https://github.com/Creator54/awrit/commit/f3eb0a5deba9863a5333747a018e5e1970bd4127))
* use lowercase leftbuttondown modifiers per Electron API ([65a0295](https://github.com/Creator54/awrit/commit/65a0295a92c47584c32b0f7e5afa6348fa7242a8))
* use native paste instead of insertText for iframe compatibility ([544fa95](https://github.com/Creator54/awrit/commit/544fa95d160a5df70b7d75569020b998267aa7f1))
* **windows:** synchronize layout node dimensions on window resize ([45fde52](https://github.com/Creator54/awrit/commit/45fde523720f9baab4357aac2c4babaa656e96c1))


### Performance

* add memory optimization flags and disable spellchecker ([a5bc62c](https://github.com/Creator54/awrit/commit/a5bc62ce264f66038ad9a4ada5a9c3ff5a1dc8f3))
* cache navigation overlay arrow buffers ([2fa9dff](https://github.com/Creator54/awrit/commit/2fa9dff69e0800c3e1d0b4f615f6e9e24aa097dd))
* consolidate optimizations and ensure regression-free stability ([f397b37](https://github.com/Creator54/awrit/commit/f397b37698cf76e6e6adcda401b2a8d5c5bd5bd3))
* dynamically throttle offscreen framerates (using terminal focus) ([b814007](https://github.com/Creator54/awrit/commit/b814007f69f1dd9300c53628b271d5152e149add))
* eliminate 32MB pre-fill buffer allocations on window resize ([9f6b20a](https://github.com/Creator54/awrit/commit/9f6b20a65535843b33c7a1c34261ca71dad5245d))
* implement input throttling and SIMD pass optimizations ([10c815a](https://github.com/Creator54/awrit/commit/10c815ad44cc2733b5b44b1774ba62e013c83d8c))
* limit offscreen frame rate to 30fps content / 15fps toolbar ([b68bc0e](https://github.com/Creator54/awrit/commit/b68bc0e304a33b2c5f1fd7f41b989f9828ddc7a0))
* optimize BGRA-&gt;RGBA conversion using dirty rects ([bdd4fcc](https://github.com/Creator54/awrit/commit/bdd4fcc156491d1ce5320a0dd2170840cc3ba072))
* optimize video playback and rendering for kitty terminal ([5eea1d8](https://github.com/Creator54/awrit/commit/5eea1d8d1eb0b41aeb7e0fb74e55f62f504a2b32))
* skip chrome extensions init when no extensions configured ([b764918](https://github.com/Creator54/awrit/commit/b764918096f9255191905e31cd14843337be5d32))
* **startup:** aggressive screen clearing and prioritized painting ([56f78d7](https://github.com/Creator54/awrit/commit/56f78d7f83899bccb40de848ab3069ca5450567e))
* switch config watcher from polling to inotify (fs.watch) ([5c7013a](https://github.com/Creator54/awrit/commit/5c7013a4269e620ce03744a7f8240ce3bfdd68f6))

## [2.1.0](https://github.com/Creator54/awrit/compare/v2.0.5...v2.1.0) (2026-11-16)


### Features

* **plugin:** Claude chat plugin and awrit skill ([6fb13cd](https://github.com/Creator54/awrit/commit/6fb13cdf942677bea091ec803ec09b206dc47d36))
* shared browser owner, agent tools, design mode, Android and remote ([0cda34f](https://github.com/Creator54/awrit/commit/0cda34f54e0b1a8d027e6590b5c5cfd39cf17120))


### Fixes

* externalize awrit-native-rs in bundle; add uninstall to install.sh ([8f3b06e](https://github.com/Creator54/awrit/commit/8f3b06e26fc840eb0ac8202812d871bc0a60000f))
