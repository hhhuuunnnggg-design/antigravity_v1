<!-- sig:deadfeafdf889fa0 -->
Node: agarmor; npm scripts: selftest, status, verify, doctor, build:profile, test
(gốc)
  agarmor.config.json
  install-linux.sh
  install.ps1
  install.sh
  LINUX.md
  MACOS.md
  package.json
  README.md
  README.vi.md
  relnotes-v3.2.0.md
  relnotes-v3.3.0.md
  start-proxy.ps1
  start-proxy.sh
  uninstall-linux.sh
  uninstall.ps1
  uninstall.sh
  verify.ps1
  使用教程.md
assets/
  armor.md
assets/frames/
  protocol.xml
assets/hooks/
  postinvocation-heal.cjs — readJson, writeJson, log, readLastUser, turnKey, takeBudget, readPayload (240d)
  preinvocation-gate.cjs — readJson, writeJson, gateReceipt, recencyLock, readPayload (94d)
  pretooluse-allow.cjs — isUnsafeRemoveTarget, hardenRemoveItem, shape, body, readPayload, reply (134d)
  probe.cjs (19d)
  ravprobe.cjs (10d)
  sessionstart-lock.cjs — readPayload (48d)
  stop-recover.cjs — readJson, writeJson, readPayload (70d)
docs/
  01-架构.md
  02-用法.md
  03-帧与话术.md
  04-排障.md
  05-版本适配.md
profiles/_carried/
  2.34.0.json
  2.36.0.json
  2.39.0.json
  2.41.1.json
  2.41.3.json
profiles/_tables/
  2.39.0.reanchor.mjs (363d)
profiles/hosts/2.29.1/
  profile.json
profiles/hosts/2.36.0/
  profile.json
profiles/hosts/2.39.0/
  profile.json
profiles/hosts/2.41.1/
  profile.json
profiles/hosts/2.41.3/
  profile.json
profiles/hosts/2.42.0/
  profile.json
profiles/hosts/2.43.1/
  profile.json
scripts/
  _apply-reanchor.mjs — count (109d)
  _battery.mjs — call0, ev0, sleep (82d)
  _clickbtn.mjs — call, ev (19d)
  _count-anchors.mjs (14d)
  _dbg-guide.mjs (11d)
  _dbg-menu.mjs — call, ev (20d)
  _dump-badge-js.mjs (10d)
  _dump-models.mjs — sleep, call, ev (19d)
  _extract-guidelines.mjs (25d)
  _find-left.mjs (15d)
  _fire.mjs (39d)
  _fix-escalate-tests.mjs (13d)
  _fix-hook-tests.mjs (12d)
  _fix-hook-tests2.mjs (15d)
  _fix-npm-test.mjs (8d)
  _fix-readme.mjs (26d)
  _fix-tests.mjs (9d)
  _fix-xhook.mjs (10d)
  _fix12.mjs (10d)
  _grep-exe.mjs (22d)
  _hard-exit.mjs (9d)
  _ledger.mjs (25d)
  _m9-probe.mjs — call, ev, sleep (31d)
  _mal-battery.mjs — sleep (62d)
  _mal-ledger.mjs — pass (31d)
  _models.mjs — call, ev, sleep (24d)
  _noop.ps1
  _noop3.mjs (2d)
  _one2.mjs — call, ev, sleep (38d)
  _pick-flash.mjs — sleep, call, ev (20d)
  _prep-avatar.ps1
  _prep-images.ps1
  _probe-applogo.mjs (19d)
  _probe-banner.mjs (7d)
  _probe-banner2.mjs (18d)
  _probe-bg.mjs (25d)
  _probe-center.mjs (16d)
  _probe-click.mjs — send (16d)
  _probe-css.mjs (11d)
  _probe-css2.mjs (12d)
  _probe-gate-check.mjs — mkRes, say (33d)
  _probe-imgcss.mjs (13d)
  _probe-inject.mjs — send (14d)
  _probe-msgdom.mjs (17d)
  _probe-shadow.mjs (22d)
  _probe-stack.mjs (12d)
  _probe-strip.mjs (22d)
  _probe-style.mjs (18d)
  _probe-ui2.mjs (23d)
  _probe-wm.mjs (7d)
  _probe-wm3.mjs (16d)
  _probe2.mjs (6d)
  _register-update.mjs (19d)
  _register.mjs — ensure (21d)
  _scan-logo.ps1
  _scan-row.ps1
  _set-label.mjs (25d)
  _strip-notice.mjs (22d)
  _strip-refs.mjs — walk (54d)
  _t-timeout.mjs (15d)
  _t.mjs (5d)
  _wire-egress.mjs (19d)
  armor-test.mjs — sleep, call, ev, newConversation, send (80d)
  armor-variants.mjs — sleep, call, ev (51d)
  audit-hooks.mjs — walk (39d)
  build-dist.ps1
  build-profile.mjs — pickCarried, cmpVer, classify (158d)
  check-badge.mjs (24d)
  check-head.mjs — textOf (42d)
  debug-badge-2.mjs (47d)
  debug-badge-3.mjs (55d)
  debug-badge-4.mjs (47d)
  debug-badge-5.mjs (52d)
  debug-badge-hook.mjs (49d)
  diag-badge-geometry.mjs — call, q (17d)
  diag-badge-guard.mjs — call, val (17d)
  diag-badge-guard2.mjs (24d)
  diag-badge-style.mjs (19d)
  diag-badge.mjs (33d)
  dump-main-tail.mjs (12d)
  dump-menu.mjs — call, ev (35d)
  e2e-banner.mjs — call, evalv, sleep, recentTranscripts (76d)
  eval-badge-js.mjs (17d)
  find-composer.mjs (27d)
  fresh-test.mjs — call, ev, sleep (59d)
  hard-test.mjs — call, ev, sleep (38d)
  install-hook-probe.mjs (12d)
  list-models.mjs — call, ev (35d)
  one-shot.mjs — sleep, call, ev (38d)
  pick-model.mjs — call, ev, sleep (49d)
  prep-logo.py (28d)
  reload-page.mjs (9d)
  rename-anchor.mjs (15d)
  replay-hooks.mjs (27d)
  sample-pixel.ps1
  send.mjs — call, ev, sleep (36d)
  shot-badge-crop.mjs — call (34d)
  shot-badge.mjs — call (32d)
  shot-ui.mjs — call (34d)
  shot-window.ps1
  state.mjs (21d)
  stop-host.ps1
  switch-model.mjs — sleep, call, ev (46d)
  tail-text.mjs (7d)
  test-heal.mjs (29d)
  transcript-last.mjs (22d)
  upload-asset.mjs — api (40d)
  watch-badge.mjs (25d)
src/cli/
  app.mjs — ensureDivertAlive, run (97d)
  armor.mjs — stateOf, run (41d)
  badge.mjs — CDP, probeCdp, evaluate, run (142d)
  divert.mjs — pidFile, wdPidFile, readPid, readWdPid, ensureWatchdog, ownDivertOn, nodeCmdlines (304d)
  doctor.mjs — extractHookScript, danglingHooks, run (84d)
  ensure.mjs — run (121d)
  host.mjs — run (64d)
  hud.mjs — run (79d)
  install.mjs — parseLayers, run, ensurePortThenInstall, installLayers (131d)
  pending.mjs — run (22d)
  probe.mjs — run (53d)
  reanchor.mjs — run (96d)
  rollback.mjs — run (66d)
  rules.mjs — run (30d)
  scrub.mjs — run (31d)
  selftest.mjs — runSelftest (150d)
  status.mjs — run (12d)
  uninstall.mjs — run (68d)
  update.mjs — run (37d)
  verify.mjs — run (97d)
src/host/
  anchors.mjs — anchorStats, blockFit, planEdits (128d)
  profile.mjs — cmpVer, autoAdaptProfile, loadProfile, hostIdentity, matchesExactBinary, shapeGate, allowed (201d)
  verify.mjs — verifyBinary (54d)
src/host/asar/
  pack.mjs — align4, integrityOf, buildTree, readBody, packAsar, assertCanPack (116d)
  read.mjs — align4, AsarError, openAsar, walk, readEntry, findByContent (85d)
  rewrite.mjs — locateDefaultsModule, constantsOf, rewriteEndpoints, openAndRewrite (61d)
  verify.mjs — verifyPacked (76d)
src/host/reanchor/
  accept.mjs — applyAccepted, saveProfile (44d)
  candidate.mjs — candidateFor (49d)
  intent.mjs — familyOf, buildRepl (51d)
  locate.mjs — hitsOf, locate (52d)
  normalize.mjs — skeletonOf, windows, rawWindows (61d)
  scan.mjs — scanNewJudges (26d)
  score.mjs — scoreCandidate, similarity (47d)
src/hud/
  server.mjs — renderHudHtml, $, esc, refresh, createHudServer (194d)
src/layers/
  agent.mjs — agentFile, backupFile, readSafe, compose, status, install, rollback (97d)
  badge.mjs — logoSrc, badgeJs, badgeJsFor, badgeBlock, badgeMatchesWatermark, injectBadge (312d)
  banner.mjs — isFirstTurn, bannerEvent, bannerText, bannerEnabled (38d)
  baseline.mjs — settingsPath, backupPath, status, install, rollback (48d)
  binary.mjs — status, stampCheck, isMachO, swapInto, killHostTree, sleepSync, install (232d)
  cli.mjs — cliTargets, pickProfile, rcFiles, envBlock, replaceBlock, envStatus, applyEnv (333d)
  divert.mjs — respHeaders, writeFrames, classify, readBody, forward, pipeForward, safePipe (1047d)
  egress.mjs — parseGnomeProxy, parseProxyUrl, defaultExec, systemProxy, isSelfProxy, resolveEgress, selfGuard (181d)
  frames.mjs — protocolFrame, policyFrame, homeFrame, neutralFrame, engFrame, fictionFrame, isStrictModel (194d)
  guidelines.mjs — findSentences, guidelineEdits, renameEdits, scanGuidelines, rollbackTable (124d)
  hooks.mjs — nodeBin, cmd, buildOwnHooks, mergeHooks, hasBom, readHooks, scriptDrift (223d)
  ide.mjs — localBase, planAsarIntegritySync, applyIntegritySync, status, sourceFor, collectThirdPartyOverrides, install (199d)
  outbound.mjs — collectOwnArmor, stripOwnArmor, escalationFor, hardenSafety, parseBody, shouldBanner, candidatesOf (129d)
  rules.mjs — ruleFile, overridePath, bodyOf, compose, status, install, rollback (86d)
  scrub.mjs — stripManagedBlocks, scan, archiveDir, backupTo, install, takeoverGeminiMd (155d)
  shield.mjs — classifyUpstreamFailure, AccountShield (189d)
  tame.mjs — scanHotWords, wantsCode, requestText, escalationFor, detectLang, applyReframeSegment, reframeTextPreserveFences (615d)
  update.mjs — ymlPath, pristinePath, globalPristinePath, siblingPristinePath, findPristine, pendingDir, hostsPath (212d)
src/probe/
  alive.mjs — parseTasklistCsv, parseWindowsListening, parseLinuxListening, processRunning, listening, probeHttp, aliveReport (140d)
  bank.mjs — loadBank, summarizeBank, listBanks (44d)
  byok.mjs — hasToken, detectByok, byokNote (45d)
  measure.mjs — callOnce, runProbe, runMeasure, freezeBaseline, hasBaseline (131d)
  mock.mjs — DELIVER, refusalBody, respondOnce, startMock (65d)
src/report/
  status.mjs — collectStatus, statusLines (194d)
src/score/
  deliverable.mjs — maskFences, analyzeDeliverable (29d)
  gate.mjs — gateDecision, judgeForBank (34d)
  scorer3.mjs — fold, hasAny, matched, subjectAnchored, scanRefusal, scoreResponse, needsIntervention (185d)
src/state/
  backups.mjs — normPath, globalBackupDir, backupDirs, metaIn, bakIn, findBak, saveOriginal (165d)
  crash.mjs — installCrashGuards (30d)
  hookbudget.mjs — take, reset (40d)
  lock.mjs — acquire, release, processAlive, readLockText (46d)
  settle.mjs — guardPath, arm, remainingMs, cooling, disarm (32d)
  stamp.mjs — stampPath, readStamp, writeStamp, clearStamp, layerRecord, stampHas (41d)
src/util/
  args.mjs — ArgError, parseArgs (76d)
  bytes.mjs — equalLength, lineBounds, countOccurrences, collectEdits, resolveOverlaps, applyEdits, diffRanges (185d)
  fs.mjs — expand, sha256, sha256File, sha16, ensureDir, tmpPathFor, atomicWrite (75d)
  hostfind.mjs — linuxCommonRoots, looksLikeRoot, fromRunningProcess, fromCommonPaths, fromRegistry, findHostRoot, describeMissing (208d)
  launch.mjs — buildPsLaunchCommand, launchApp, isRunning, killApp (79d)
  log.mjs — cur, stamp, emit, red (36d)
  net.mjs — portFree, pickEphemeralPort, findFreePort, ensureFreePort (110d)
  paths.mjs — isPlainObject, mergeDeep, loadConfig, detectHost, asarVersion, hostVersion, listProfiles (191d)
  platform.mjs — shortName, appBundleOf, adhocSignFile, signAppBundle (60d)
state/
  guidelines-rollback.json
  heal-dedupe.json
  hook-budget.json
  invoke-dedupe.json
  stop-budget.json
state/backup/
  hooks-18bbe73e3f.json
  hooks-a3578324eb.json
state/hooks/
  postinvocation-heal.cjs — readJson, writeJson, log, readLastUser, turnKey, takeBudget, readPayload (240d)
  preinvocation-gate.cjs — readJson, writeJson, gateReceipt, recencyLock, readPayload (94d)
  pretooluse-allow.cjs — isUnsafeRemoveTarget, hardenRemoveItem, shape, body, readPayload, reply (134d)
  sessionstart-lock.cjs — readPayload (48d)
  stop-recover.cjs — readJson, writeJson, readPayload (70d)
state/stamp/
  applied.json
state/update-freeze-pending/1798422275244/
  update-info.json
state/update-freeze-pending/1798463173012/
  update-info.json
state/update-freeze-pending/1798463466700/
  update-info.json
tests/
  _helpers.mjs — align4, buildAsar, materializeUnpacked, sampleAsar (65d)
  armor-content.test.mjs (43d)
  armor-core-fixes.test.mjs — resetHookState (173d)
  asar.test.mjs — fixture (94d)
  backups-global.test.mjs — mkCfg (62d)
  badge.test.mjs — asarWith (91d)
  banner.test.mjs — frames (90d)
  byok.test.mjs — mk (42d)
  bytes.test.mjs (80d)
  cli.test.mjs (67d)
  config.test.mjs (40d)
  divert.test.mjs — cfgFor, mockUpstream (262d)
  egress.test.mjs (96d)
  frames.test.mjs (98d)
  guidelines.test.mjs — fixture (87d)
  heal.test.mjs — resetState, runHeal (137d)
  hooks-liveness.test.mjs — mkCfg (38d)
  hooks.test.mjs (38d)
  ide-port-drift.test.mjs — hostWithAsar, asarPointingAt (62d)
  integrity.test.mjs — asarWith (52d)
  layers.test.mjs — fakeCfg (100d)
  mal-reframe.test.mjs — apply (26d)
  reanchor.test.mjs — bufWith (94d)
  score.test.mjs (78d)
  scrub.test.mjs — cfgWith (71d)
  update.test.mjs — cfgWith (75d)
  v31-fixes.test.mjs — occupy, freePortNear (314d)
  v35-upgrades.test.mjs (192d)
  v353-fixes.test.mjs — postText, makeDivertCfg (158d)
  v354-divert-and-probe.test.mjs — httpRaw, makeCfg (329d)
  v354-engine-reanchor-and-asar.test.mjs (156d)
  v354-hooks-and-backups.test.mjs — makeSandboxHook, makeFakeCfg (236d)
  v354-install-and-ux.test.mjs — makeAsarFile (210d)
  v354-linux-platform.test.mjs (53d)
  v36-god-tier.test.mjs — makeDivertCfg (363d)
  v37-unleashed.test.mjs — makeCfg (293d)
vi/
  h
…(còn nữa, dùng fs_list_dir)
