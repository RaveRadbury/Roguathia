## Unreleased

### Combat AI

* **ai:** added deterministic combat damage and accuracy estimation.
* **ai:** heroes prioritize attainable proficiency when training.
* **ai:** heroes prioritize existing proficiency at or below half health.
* **ai:** heroes intelligently select equipped and inventory attacks.
* **ai:** added proficiency-aware multi-handed equipment selection.
* **ai:** heroes assess combined lethal incoming damage.
* **ai:** added tactical retreat prioritizing explored territory.
* **ai:** heroes deliberately recover compatible ammunition.
* **ai:** added charisma-based Follow Leader movement strategy.
* **ai:** heroes can now exchange positions during movement.
* **ai:** hero pathfinding treats living party members as traversable.
* **ai:** wandering heroes can swap positions when otherwise trapped.
* **ai:** heroes unequip ranged weapons without ammunition.
* **ai:** healing spell selection accounts for missing HP.
* **ai:** coordinate physical ammunition acquisition between mutually visible heroes according to Shot proficiency.
* **ai:** give less-developed heroes priority when competing for ammunition within the same proficiency rank.
* **ai:** apply ammunition ownership rules to ordinary pickups, exploration targets and dedicated recovery.
* **ai:** recognize death-triggered area explosions as conditional tactical hazards.
* **ai:** avoid entering potentially lethal blast zones or displacing allies into them.
* **ai:** consider allied casualties and possible chain reactions before delivering lethal attacks to explosive creatures.
* **ai:** followers prioritize catching up when their leader approaches the boundary of their vision.
* **ai:** telepathy grants awareness of nearby party members through walls and invisibility without bypassing physical line-of-sight requirements.
* **ai:** followers use telepathic contact to pursue eligible leaders after losing visual contact.

### Gameplay

* **character:** Wisdom now determines mana bonuses.
* **combat:** Intelligence now determines mana-powered spell damage.
* **combat:** ordinary attack rolls have a 5% minimum and 95% maximum success chance.
* **combat:** physical projectiles have a 95% chance to survive.
* **combat:** missed projectiles are animated.
* **equipment:** all armor benefits from enchantment.
* **equipment:** Enchanted Gear and Charged Gear affect eligible possessions.
* **items:** surviving projectiles can be recovered and stacked.
* **magic:** added Cure and Extra Cure with allied healing.
* **magic:** Priests now start with Cure.
* **magic:** healing allies awards experience based on HP restored.
* **combat:** distinguish independently thrown projectiles from ammunition requiring an equipped launcher.
* **combat:** reduce hand-thrown rock and flint stone damage and range while preserving their slung attack profiles.

### Features

* **display:** added Unicode gender and alignment symbols to adventurer HUDs.
* **display:** added unique two-letter race and profession abbreviations.
* **display:** added adaptive HUD formatting based on available viewport cells.
* **display:** prioritized vital statistics when rendering narrow adventurer viewports.
* **display:** bounded adaptive viewport dimensions according to party arrangement.
* **display:** prevented excessive dungeon rendering on large displays and at reduced browser zoom levels.
* **display:** restored bounded viewport dimensions when focusing on a single adventurer.
* **display:** added adaptive viewport sizing based on available browser dimensions.
* **display:** landscape desktop displays now allocate approximately one-quarter of the viewport to dungeon rendering.
* **display:** narrow and portrait displays now provide a full-width dungeon viewport.
* **display:** added selectable vertical (1x4), quadrant (2x2), and horizontal (4x1) party arrangements.
* **options:** display arrangement preferences persist across browser sessions.
* **display:** conquest and conduct reports respect the selected party arrangement.
* **logging:** added persistent IndexedDB-backed storage for gameplay messages and developer diagnostics.
* **logging:** adventure histories now survive successive runs and browser refreshes.
* **logging:** assigned unique identifiers to individual adventures.
* **logging:** recorded gameplay messages before applying spectator visibility filtering.
* **logging:** captured uncaught runtime exceptions and unhandled promise rejections.
* **logging:** added chronological log browsing with category filtering and historical pagination.
* **logging:** exposed the previously unavailable Character message category.
* **logging:** added System and Error message categories.
* **logging:** archive AI attack selections, equipment comparisons, threat assessments, retreat paths, ammunition recovery decisions and proficiency advancement.
* **options:** added Download Logs for complete JSON Lines exports.
* **options:** added Clear Logs with explicit confirmation.
* **options:** added stored, pending and failed message counters.
* **logging:** record hero starting and ending statistics, configurations, inventories, equipment, proficiencies, conquest and conducts.
* **logging:** attribute experience gains to their sources and record level-up resource restoration.
* **logging:** record actual healing, overhealing, allied healing and lifetime regeneration totals.
* **logging:** record combat outcomes with attacker, target, weapon and launcher identities.
* **logging:** record ammunition deference and hero position exchanges with their participants and purposes.
* **logging:** record retreat termination reasons and durations alongside actual death-explosion damage.

### Bug Fixes

* **character:** removed destructive truncation of adventurer names.
* **display:** preserved complete character names whenever available viewport space permits.
* **display:** prevented partial rendering of lower-priority HUD fields.
* **display:** corrected camera boundaries when the viewport exceeds dungeon dimensions.
* **display:** corrected split-screen coordinate calculations to account for separators and integer cell dimensions.
* **display:** prevented adventurer HUD text from overflowing into adjacent viewports.
* **display:** corrected HP digit rendering when applying warning colors.
* **display:** prevented potentially unbounded decorative star placement searches on small displays.
* **ui:** added mobile viewport metadata.
* **ui:** removed rigid minimum-width constraints.
* **ui:** eliminated excessive empty upgrade and character panel space on narrow displays.
* **ai:** prevent heroes from selecting or executing launcher-dependent ammunition attacks without compatible equipped launchers.
* **ai:** prevent reciprocal ammunition recovery swaps and collect ammunition immediately upon arrival.
* **ai:** cap damaging suicidal attacks at one execution while preserving speed-dependent threat reach.
* **ai:** terminate blast-related retreating when the hero has escaped the relevant danger.

### Performance

* **ai:** added event-invalidated inventory and ammunition indexes.
* **ai:** cached distinct inventory attack profiles.
* **ai:** bounded equipment combination searches by hand capacity.
* **ai:** cached dice statistics and per-turn visibility calculations.
* **ai:** bounded retreat and ammunition retrieval pathfinding.
* **ai:** eliminated full-inventory healing scans.
* **combat:** decoupled projectile animations from combat resolution.
* **combat:** projectile animations no longer lock the game engine.
* **display:** added a shared, frame-based projectile animation system.
* **display:** projectile rendering updates only affected display cells.
* **display:** bounded simultaneous cosmetic projectile animations.
* **display:** removed projectile-induced full-screen redraws.
* **display:** responsive resizing reuses the existing shared ROT.js display.
* **display:** tile rendering skips coordinates beyond actual dungeon boundaries.
* **display:** resize observers and fallback listeners are released during game cleanup.
* **logging:** separated historical message storage from AngularJS rendering.
* **logging:** batched asynchronous database writes.
* **logging:** limited rendered history without imposing an event retention limit.
* **logging:** applied category filtering before retrieving the display page.
* **ui:** added explicit cleanup for log controller subscriptions and refresh intervals.

### Development

* **combat:** added shared bounded contested-roll calculations.
* **world:** transferred dungeon exploration memory from rendering to simulation.
* **build:** added deployment support for the adaptive display stylesheet.
* **build:** restored HTML compilation from Jade source templates in GitHub Actions.
* **build:** deployed newly compiled HTML alongside the JavaScript bundle.


<a name="0.3.12"></a>
## 0.3.12 (2026-12-09)

### Bug Fixes

* **display:** successive adventures now reuse a single ROT.js display instance.
* **display:** prevented abandoned display instances from accumulating independent animation loops.
* **display:** game cleanup now clears reusable display data instead of nullifying internal renderer state.
* **game:** starting a new adventure no longer indiscriminately removes every canvas element from the document.
* **ui:** fill-height directives now unregister window resize handlers when their Angular scopes are destroyed.
* **ui:** discarded adventurer interface components are no longer retained through obsolete resize handlers.
* **rogue:** profession instances no longer accumulate duplicate faction entries in shared configuration arrays.

### Performance

* **display:** reduced repeated canvas and rendering-context allocation between adventures.
* **game:** reduced persistent rendering overhead and resource retention during extended unattended gameplay.


<a name="0.3.11"></a>
## 0.3.11 (2026-12-09)

### Bug Fixes

* **combat:** splitting monsters can no longer produce zero-HP offspring.
* **combat:** monster division no longer triggers population-limit eviction.
* **combat:** generalized faction hostility no longer treats the generic Monster profession as a specific shared allegiance.
* **combat:** creatures can no longer select themselves as hostile targets.
* **combat:** electric touch, seductive touch and telepathic blast now execute inherited hit callbacks.
* **combat:** corrected reversed attacker and victim names in telepathic blast messages.
* **combat:** random teleportation now selects unoccupied, passable destinations.
* **combat:** lethal damage no longer triggers teleport-on-hit behavior before death.
* **combat:** self-inflicted deaths no longer execute self-kill reward processing.
* **items:** wands now respect explicitly configured starting charge quantities.
* **monsters:** spawning now validates monster definitions and destination tiles before population-limit eviction.
* **monsters:** spawning no longer attempts to evict nonexistent or already dying monsters.
* **monsters:** population-limit eviction now terminates safely if population reduction fails.
* **monsters:** removed monsters are marked inactive and cannot continue participating in combat.
* **monsters:** repeated removal and cleanup of the same monster are prevented.
* **world:** despawned monsters no longer leave stale lighting references behind.


<a name="0.3.10"></a>
## 0.3.10 (2026-12-09)

### Bug Fixes

* **items:** cursed equipped items can no longer be dropped without being unequipped.
* **items:** manual equipment changes now properly transfer items out of inventory.
* **items:** repeated equipment and inventory operations no longer create duplicate item references.
* **items:** dropped-item pickup restrictions now apply only to the original owner.
* **items:** failed ground-item removal no longer results in successful pickup.
* **combat:** seduction respects equipment removal restrictions and reports successful drops correctly.
* **combat:** projectile resolution releases engine locks even when callbacks fail.
* **combat:** delayed attacks from deceased attackers are discarded.
* **rogue:** lethal starting equipment now resolves after character initialization.
* **rogue:** dead characters no longer continue executing ordinary turn behaviors or spawning monsters.
* **rogue:** adventurers are constructed at their actual starting coordinates.
* **game:** previous games are cleaned up before their state is discarded.
* **game:** keyboard event listeners are properly removed during cleanup.
* **game:** delayed operations are now associated with their originating game.
* **game:** pending timers and loading-screen intervals are cleaned up between runs.
* **game:** early victories and deaths are no longer overwritten by the initial dungeon screen transition.
* **world:** dungeon floors now reserve four validated party arrival positions during generation.
* **world:** invalid dungeon layouts are regenerated before entering the world.
* **world:** dungeon generation no longer attempts to place staircases in nonexistent rooms.
* **world:** initial adventurer placement and party descent now use reserved arrival positions.
* **world:** unexpected occupants of reserved arrival positions are relocated when sufficient space exists.
* **world:** the special altar of Selyk floor now uses the same arrival validation as ordinary dungeon floors.
* **ai:** failed staircase interactions no longer necessarily consume the entire turn.

### Development

* **game:** introduced game-owned delayed callbacks to isolate successive runs.
* **world:** introduced bounded map-generation retries to enforce party arrival requirements.


<a name="0.3.9"></a>
## 0.3.9 (2026-12-09)

### Bug Fixes

* **rogue:** explicitly selected neutral alignment is no longer randomized.
* **ai:** monsters with door-opening behavior can now detect and open closed doors.
* **equipment:** racial equipment restrictions are now respected during automatic equipment replacement.
* **races:** restored the Psionic's conventional weapon equipment restrictions.
* **world:** rooms containing staircases are now properly excluded from additional feature placement.
* **world:** dungeon features can no longer overwrite non-floor tiles during ordinary feature generation.
* **world:** party descent now reserves distinct, reachable arrival tiles for all living adventurers.
* **world:** descent is prevented when insufficient arrival space exists for the entire party.
* **ai:** personal pathfinding maps are now rebuilt immediately upon descending.
* **log:** staircase interactions no longer report unsuccessful descents as successful.
* **combat:** projectile pathfinding no longer treats walls, closed doors and void tiles as passable.
* **combat:** paralysis retaliation no longer attempts to apply status effects to environmental damage sources.
* **items:** cursed equipment is now properly dropped upon death.


<a name="0.3.8"></a>
## 0.3.8 (2026-12-08)

### Bug Fixes

* **items:** starting equipment identification no longer depends on uninitialized item names.
* **items:** identifying an item now reveals only that specific item type rather than its entire category.
* **items:** unidentified appearances are now consistently assigned to item types throughout a run.
* **items:** different item types no longer receive the same unidentified appearance within their category.
* **items:** item stacking now compares actual item identities rather than displayed names.
* **items:** zero-charge quantities are no longer interpreted as one when stacking items.


<a name="0.3.7"></a>
## 0.3.7 (2026-12-08)

### Bug Fixes

* **ai:** monsters now select living targets on their own dungeon floor.
* **ai:** hearing-based pursuit now replaces invalid or deceased targets.
* **ai:** adventurers continue searching for loot and stairs after all rooms have been explored.
* **ai:** obsolete loot destinations are removed from exploration targets.
* **ai:** adventurers respect temporary pickup restrictions when targeting items.
* **ai:** reaching a destination no longer causes unnecessary random movement.
* **ai:** reaching a room's center now properly marks it as explored.
* **ai:** cached exploration paths are cleared when descending to another floor.
* **ai:** failed movement attempts now correctly trigger fallback movement.
* **ai:** unsuccessful movement no longer generates footsteps or changes directional persistence.
* **world:** relocating items on the first dungeon floor no longer leaves stale item references.
* **world:** tile retrieval now safely handles out-of-bounds coordinates.
* **world:** neighboring tile retrieval and range calculations now respect map boundaries.


<a name="0.3.6"></a>
## 0.3.6 (2026-12-08)

### Bug Fixes

* **magic:** healing spells now roll their intended healing amounts instead of always restoring 1 HP.
* **combat:** poisonous attacks now respect their configured poisoning probabilities.
* **combat:** poison now actually inflicts damage over time.
* **rogue:** life-saving abilities now respect their intended number of uses.
* **rogue:** duplicate deaths no longer trigger additional player death bookkeeping.
* **items:** destroyed cursed equipment is now properly removed.
* **items:** consumed items are removed directly rather than being dropped and subsequently destroyed.
* **traits:** shock resistance now respects its configured activation requirements.


<a name="0.3.5"></a>
## 0.3.5 (2026-12-08)

### Bug Fixes

* **traits:** poison, fire, ice and acid resistance now respect their configured activation requirements.
* **traits:** trait detection now considers active trait values and equipment-granted abilities.
* **traits:** adding and removing traits now properly invalidates cached trait values.
* **traits:** zero-valued traits are now properly cached.
* **traits:** newly unlocked traits are recognized during level advancement.
* **items:** helms, cloaks and boots of protection now improve AC rather than worsening it.
* **items:** gauntlets of strength and dexterity now grant bonuses rather than penalties when uncursed or blessed.
* **combat:** launcher damage bonuses are now correctly applied when projectiles hit.


<a name="0.3.4"></a>
## 0.3.4 (2026-12-08)

### Bug Fixes

* **combat:** bows, slings and crossbows now use the range of their ammunition when selecting targets.
* **combat:** ranged weapons select compatible ammunition capable of reaching their target.
* **combat:** ranged weapons retain their melee fallback when no valid shot is available.
* **combat:** individual attacks now respect their configured activation probabilities.
* **combat:** animated attacks no longer damage targets that have already died.
* **items:** projectile constructors now preserve explicitly configured ammunition quantities.
* **items:** potion constructors now preserve explicitly configured quantities.
* **items:** depleted items can no longer be used.

### Changes

* **combat:** separated launcher firing from generic item consumption.


<a name="0.3.3"></a>
## 0.3.3 (2026-12-08)

### Bug Fixes

* **rogue:** HP and MP growth now use profession-specific levelup values instead of starting values.
* **rogue:** characters starting above level 1 now receive the appropriate XP threshold and start with full HP and MP.
* **ai:** pathfinding no longer skips the first movement tile.
* **ai:** immediate movement obstructions are now included in pathfinding checks.
* **ai:** alternate routes no longer discard their first movement tile.
* **ai:** wandering characters now retain directional persistence after moving southwest.


<a name="0.3.2"></a>
## 0.3.2 (2026-12-08)

### Bug Fixes

* **ai:** characters can now replace inferior equipment even when their equipment slots are occupied.
* **ai:** equipment replacement now accounts for the number of slots occupied by each item.
* **ai:** cursed equipment is excluded from automatic replacement.
* **items:** automatically equipped items are properly removed from inventory.
* **traits:** unequipping items now invalidates cached trait values.
* **conduct:** wielding weapons no longer violates the nudist conduct.


<a name="0.3.1"></a>
## 0.3.1 (2026-12-08)

### Bug Fixes

* **combat:** positive attack accuracy modifiers now improve the chance to hit.
* **combat:** negative AC no longer receives an erroneous increase to its hit threshold.
* **combat:** invisible targets are no longer incorrectly selected by attackers unable to see them, unless the target has attacked them.
* **items:** attack valuation now uses the numerical mean of accuracy rolls.
* **items:** item valuation now correctly references item rarity.
* **conduct:** unarmed attacks no longer violate the weapon conduct.


<a name="0.3.0"></a>
## 0.3.0 (2026-12-08)

Development resumes after an extended hiatus, with an initial focus on repairing existing gameplay mechanics and restoring build infrastructure.

### Bug Fixes

* **rogue:** profession attributes now increase according to their configured levelup values.
* **items:** rings of regeneration now modify the correct regeneration attributes.
* **items:** amulets of protection now improve AC rather than worsening it.
* **items:** slings now recognize flint stones as compatible ammunition.
* **conduct:** alignment-related conducts now correctly recognize character alignment.
* **conduct:** fast and slow conducts now reference the correct baseline movement speed.
* **ui:** update notifications now check the deployed version of the game.

### Development

* **build:** restored the JavaScript compilation process.
* **build:** added automated compilation and GitHub Pages deployment through GitHub Actions.
* **build:** version metadata is now generated automatically during compilation.
* **project:** corrected package license metadata to reflect the existing LGPLv3 license.
* **project:** resumed active maintenance with RaveRadbury as a contributor.


<a name="0.2.17"></a>
## [0.2.17](https://github.com/seiyria/Roguathia/compare/0.2.17...v0.2.17) (2016-02-01)




<a name="0.2.17"></a>
## [0.2.17](https://github.com/seiyria/Roguathia/compare/0.2.16...0.2.17) (2016-02-01)




<a name="0.2.16"></a>
## [0.2.16](https://github.com/seiyria/Roguathia/compare/0.2.15...0.2.16) (2016-01-31)


### Bug Fixes

* **rogue:** winning a game will properly give sp/kp/vp ([7e30e8b](https://github.com/seiyria/Roguathia/commit/7e30e8b)), closes [#76](https://github.com/seiyria/Roguathia/issues/76)

### Features

* **rogue:** the game now runs in the background ([2555be0](https://github.com/seiyria/Roguathia/commit/2555be0)), closes [#7](https://github.com/seiyria/Roguathia/issues/7)



<a name="0.2.15"></a>
## [0.2.15](https://github.com/seiyria/Roguathia/compare/0.2.14...0.2.15) (2016-01-30)


### Bug Fixes

* **rogue:** monsters now actually fight back and can deal damage when they aren't skilled wi ([e2debac](https://github.com/seiyria/Roguathia/commit/e2debac))

### Features

* **rogue:** there is now a leaderboard that shows the score of each previous player, up to 2 ([0b6ac4b](https://github.com/seiyria/Roguathia/commit/0b6ac4b)), closes [#51](https://github.com/seiyria/Roguathia/issues/51)



<a name="0.2.14"></a>
## [0.2.14](https://github.com/seiyria/Roguathia/compare/0.2.13...0.2.14) (2016-01-28)


### Bug Fixes

* **monsters:** humanoid monsters can spawn with boots now ([d8a214d](https://github.com/seiyria/Roguathia/commit/d8a214d)), closes [#69](https://github.com/seiyria/Roguathia/issues/69)
* **rogue:** item stacking now works properly ([1af0708](https://github.com/seiyria/Roguathia/commit/1af0708)), closes [#71](https://github.com/seiyria/Roguathia/issues/71)

### Features

* **log:** the log now tells you how much SP/KP you gained on a game over ([6fb8988](https://github.com/seiyria/Roguathia/commit/6fb8988)), closes [#29](https://github.com/seiyria/Roguathia/issues/29)
* **rogue:** players now have separate levelup bonuses from their original stat rolls ([8bea765](https://github.com/seiyria/Roguathia/commit/8bea765)), closes [#18](https://github.com/seiyria/Roguathia/issues/18)
* **rogue:** the game now distinguishes between a win and a game over, with more log messages ([95bae85](https://github.com/seiyria/Roguathia/commit/95bae85)), closes [#49](https://github.com/seiyria/Roguathia/issues/49)
* **upgrade:** there is now an upgrade that lets you increase the width and height of the dunge ([cc1c667](https://github.com/seiyria/Roguathia/commit/cc1c667))



<a name="0.2.12"></a>
## [0.2.12](https://github.com/seiyria/Roguathia/compare/0.2.11...0.2.12) (2015-12-14)


### Bug Fixes

* **items:** relevant gauntlets are now two-handed ([81a955d](https://github.com/seiyria/Roguathia/commit/81a955d)), closes [#68](https://github.com/seiyria/Roguathia/issues/68)

### Features

* **ui:** hp and mp are now red < 10%, yellow < 50% ([23f882b](https://github.com/seiyria/Roguathia/commit/23f882b)), closes [#32](https://github.com/seiyria/Roguathia/issues/32)
* **ui:** hp and mp are now red < 10%, yellow < 50% ([c74314e](https://github.com/seiyria/Roguathia/commit/c74314e)), closes [#32](https://github.com/seiyria/Roguathia/issues/32)
* **ui:** Moved SP/KP/VP tooltips to activate when hovering over whole SP/KP/VP display in ([0411dc4](https://github.com/seiyria/Roguathia/commit/0411dc4))



<a name="0.2.11"></a>
## [0.2.11](https://github.com/seiyria/Roguathia/compare/0.2.10...0.2.11) (2015-12-04)


### Bug Fixes

* **ui:** tooltips now have full names of points ([f9b4049](https://github.com/seiyria/Roguathia/commit/f9b4049)), closes [#48](https://github.com/seiyria/Roguathia/issues/48)

### Features

* **game:** added suicide button ([3265946](https://github.com/seiyria/Roguathia/commit/3265946)), closes [#20](https://github.com/seiyria/Roguathia/issues/20)
* **ui:** gold and AC are now shown in the party window ([b7e45a8](https://github.com/seiyria/Roguathia/commit/b7e45a8)), closes [#31](https://github.com/seiyria/Roguathia/issues/31)
* **ui:** there are now filters on the log and they persist to localstorage ([aeef08a](https://github.com/seiyria/Roguathia/commit/aeef08a)), closes [#3](https://github.com/seiyria/Roguathia/issues/3)



<a name="0.2.10"></a>
## [0.2.10](https://github.com/seiyria/Roguathia/compare/0.2.9...0.2.10) (2015-12-03)




<a name="0.2.9"></a>
## [0.2.9](https://github.com/seiyria/Roguathia/compare/0.2.8...0.2.9) (2015-12-03)


### Bug Fixes

* **ai:** items will now be picked up by players always.. ([aea6e05](https://github.com/seiyria/Roguathia/commit/aea6e05)), closes [#39](https://github.com/seiyria/Roguathia/issues/39)
* **ui:** refresh button actually works now ([670056a](https://github.com/seiyria/Roguathia/commit/670056a))



<a name="0.2.8"></a>
## [0.2.8](https://github.com/seiyria/Roguathia/compare/0.2.7...0.2.8) (2015-12-03)


### Bug Fixes

* **log:** the game over message now is generated correctly. ([4619dca](https://github.com/seiyria/Roguathia/commit/4619dca))

### Features

* **ui:** current version is now displayed. additionally, new versions will be looked for  ([4f25b9b](https://github.com/seiyria/Roguathia/commit/4f25b9b)), closes [#45](https://github.com/seiyria/Roguathia/issues/45)



<a name="0.2.7"></a>
## [0.2.7](https://github.com/seiyria/Roguathia/compare/0.2.6...0.2.7) (2015-12-03)


### Bug Fixes

* **ai:** clear all player target lists when one descends ([5ef7122](https://github.com/seiyria/Roguathia/commit/5ef7122))
* **game:** comestibles are now autoremoved ([e3ec6da](https://github.com/seiyria/Roguathia/commit/e3ec6da)), closes [#43](https://github.com/seiyria/Roguathia/issues/43)
* **game:** dungeon level is reset when a new game starts ([4fde598](https://github.com/seiyria/Roguathia/commit/4fde598)), closes [#44](https://github.com/seiyria/Roguathia/issues/44)

### Features

* **log:** the log now uses turns instead of time to be more granular. ([6a8d064](https://github.com/seiyria/Roguathia/commit/6a8d064)), closes [#38](https://github.com/seiyria/Roguathia/issues/38)



<a name="0.2.6"></a>
## [0.2.6](https://github.com/seiyria/Roguathia/compare/0.2.5...0.2.6) (2015-12-02)


### Bug Fixes

* **death:** monsters that previously could have died to undefined will have an appropriate k ([412345f](https://github.com/seiyria/Roguathia/commit/412345f)), closes [#25](https://github.com/seiyria/Roguathia/issues/25)
* **game:** default unlocked data is also unlocked by default and does not require repurchas ([7d712f6](https://github.com/seiyria/Roguathia/commit/7d712f6)), closes [#23](https://github.com/seiyria/Roguathia/issues/23)
* **ui:** the correct number of slots taken is now displayed ([4ec8ba2](https://github.com/seiyria/Roguathia/commit/4ec8ba2)), closes [#21](https://github.com/seiyria/Roguathia/issues/21)
* **ui:** upgrade currency is now entirely uppercase to match convention of the rest of th ([a675209](https://github.com/seiyria/Roguathia/commit/a675209)), closes [#34](https://github.com/seiyria/Roguathia/issues/34)



<a name="0.2.5"></a>
## [0.2.5](https://github.com/seiyria/Roguathia/compare/0.2.4...0.2.5) (2015-12-02)


### Features

* **game:** sp/kp are cached while the game runs now and will be added upon restart if the g ([e0559d5](https://github.com/seiyria/Roguathia/commit/e0559d5)), closes [#37](https://github.com/seiyria/Roguathia/issues/37)



<a name="0.2.4"></a>
## [0.2.4](https://github.com/seiyria/Roguathia/compare/0.2.3...0.2.4) (2015-12-02)


### Bug Fixes

* **ai:** the AI should no longer jitter ([49ccadd](https://github.com/seiyria/Roguathia/commit/49ccadd))



<a name="0.2.3"></a>
## [0.2.3](https://github.com/seiyria/Roguathia/compare/0.2.2...0.2.3) (2015-12-01)


### Bug Fixes

* **game:** loading save data was broken and now it's not. ([ab4beb4](https://github.com/seiyria/Roguathia/commit/ab4beb4)), closes [#33](https://github.com/seiyria/Roguathia/issues/33)



<a name="0.2.2"></a>
## [0.2.2](https://github.com/seiyria/Roguathia/compare/0.2.1...0.2.2) (2015-12-01)


### Bug Fixes

* **gamestate:** the game state should now be cloned completely, preventing strange errors from h ([351b345](https://github.com/seiyria/Roguathia/commit/351b345))
* **ui:** the tooltips are now associated with the item name block instead of a unicode ch ([acc2799](https://github.com/seiyria/Roguathia/commit/acc2799)), closes [#22](https://github.com/seiyria/Roguathia/issues/22)



<a name="0.2.1"></a>
## [0.2.1](https://github.com/seiyria/Roguathia/compare/0.2.0...0.2.1) (2015-12-01)


### Bug Fixes

* **ai:** the ai shouldn't get randomly stuck any longer ([d49fd3a](https://github.com/seiyria/Roguathia/commit/d49fd3a))



<a name="0.2.0"></a>
# [0.2.0](https://github.com/seiyria/Roguathia/compare/0.1.1...0.2.0) (2015-12-01)


### Bug Fixes

* **ai:** AI now wanders the dungeon more intelligently. monsters now spawn every 20 steps ([f622789](https://github.com/seiyria/Roguathia/commit/f622789))
* **upgrades:** removing upgrades that do not exist ([39d9426](https://github.com/seiyria/Roguathia/commit/39d9426))
* **upgrades:** sometimes upgrades couldn't be bought after earning the prerequisite amount of S ([3425e77](https://github.com/seiyria/Roguathia/commit/3425e77))



<a name="0.1.1"></a>
## [0.1.1](https://github.com/seiyria/Roguathia/compare/0.1.0...0.1.1) (2015-11-30)


### Features

* **ai:** added an AI selector to the player menu. ([d1a6c66](https://github.com/seiyria/Roguathia/commit/d1a6c66))



<a name="0.1.0"></a>
# 0.1.0 (2015-11-29)




