// ==UserScript==
// @name         YouTube Auto-Skip (cover + mute + 16x + skip)
// @namespace    aleluya.wblock.yt-autoskip
// @version      1.0.0
// @description  Detects YouTube ads, covers the player, mutes and fast-forwards them at 16x, and auto-clicks Skip. Blocks no requests, so it never trips YouTube's anti-adblock.
// @author       Ale
// @match        https://www.youtube.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ---- Config -------------------------------------------------------------
  const AD_SPEED    = 16;             // playback rate applied to ads. 16 is the
                                      // practical ceiling — browsers clamp/stall
                                      // higher rates, so don't raise this.
  const SEEK_TO_END = true;           // also jump to the ad's end (instant when it works; flip off if it misbehaves)
  const POLL_MS     = 300;            // safety-net interval; the observer does the fast reacting
  const COVER_TEXT  = 'Skipping ad…';

  // ---- Volatile selectors -------------------------------------------------
  // YouTube renames these periodically. If skipping ever breaks after a
  // YouTube update, THIS is the only place you need to touch. (How to find the
  // new names: play an ad, open the inspector, and read the player's class list
  // and the skip button's class.)
  const PLAYER_SEL = '#movie_player, .html5-video-player';
  const SKIP_SELS  = [
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button',
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button-container button',
  ];

  // ---- State --------------------------------------------------------------
  let adActive   = false;   // are we currently inside an ad?
  let savedRate  = 1;       // user's playback rate, captured when an ad starts
  let savedMuted = false;   // user's mute state, captured when an ad starts
  let cover      = null;

  // ---- Cover --------------------------------------------------------------
  function ensureCover(player) {
    if (cover && cover.isConnected) return cover;
    cover = document.createElement('div');
    cover.textContent = COVER_TEXT;
    Object.assign(cover.style, {
      position: 'absolute',
      inset: '0',
      zIndex: '1000',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#000',
      color: '#fff',
      font: '500 15px/1.4 -apple-system, system-ui, sans-serif',
      letterSpacing: '0.02em',
      pointerEvents: 'none',   // never trap clicks; the skip is programmatic
    });
    // Mounting the cover INSIDE the player makes it follow theater mode and
    // fullscreen automatically — no resize math, no chasing coordinates.
    player.appendChild(cover);
    return cover;
  }

  const showCover = (player) => { ensureCover(player).style.display = 'flex'; };
  const hideCover = () => { if (cover) cover.style.display = 'none'; };

  // ---- Core ---------------------------------------------------------------
  function handle() {
    const player = document.querySelector(PLAYER_SEL);
    if (!player) return;

    const video = player.querySelector('video');
    const isAd  = player.classList.contains('ad-showing') ||
                  player.classList.contains('ad-interrupting');

    if (isAd && video) {
      // Transition INTO an ad: remember the user's own settings once.
      if (!adActive) {
        adActive   = true;
        savedRate  = video.playbackRate || 1;
        savedMuted = video.muted;
      }

      showCover(player);

      // Re-assert every pass — YouTube resets the rate mid-ad.
      if (video.playbackRate !== AD_SPEED) video.playbackRate = AD_SPEED;
      if (!video.muted) video.muted = true;

      // Instant skip when the ad reports a real, finite length. Land just shy
      // of the end — seeking to *exactly* duration can wedge the element in an
      // `ended` state that hangs before content resumes.
      if (SEEK_TO_END && isFinite(video.duration) && video.duration > 0) {
        try { video.currentTime = video.duration - 0.1; } catch (e) { /* ignore */ }
      }

      // Click any Skip button variant the moment it exists.
      for (const sel of SKIP_SELS) {
        const btn = player.querySelector(sel);
        if (btn) { btn.click(); break; }
      }
    } else if (adActive) {
      // Transition OUT of the ad: restore exactly what the user had.
      adActive = false;
      if (video) {
        video.playbackRate = savedRate;
        video.muted        = savedMuted;
      }
      hideCover();
    }
  }

  // ---- Wiring -------------------------------------------------------------
  function start() {
    const player = document.querySelector(PLAYER_SEL);
    if (!player) { setTimeout(start, 500); return; }   // player not built yet

    // Observer = fast reaction (class flip + skip-button insertion).
    // Interval = cheap safety net if a mutation is ever missed, and it also
    // re-queries the player fresh, so detection survives YouTube swapping it
    // during SPA navigation between videos.
    new MutationObserver(handle).observe(player, {
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
      subtree: true,
    });
    setInterval(handle, POLL_MS);
    handle();
  }

  start();
})();
