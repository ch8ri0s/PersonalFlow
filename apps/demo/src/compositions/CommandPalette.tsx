/**
 * Sequence 5: Search / Command Palette
 * Spotlight-style entry (⌘K), characters typed, results cascade in.
 *
 * Duration: 6s @ 30fps = 180 frames
 */
import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { AppShell } from '../components/AppShell';
import { colors, fonts, radius } from '../tokens/brand';

interface Result {
  type: 'contact' | 'company' | 'action';
  label: string;
  subtitle: string;
  icon: string;
  color: string;
  kbd?: string;
}

const RESULTS: Result[] = [
  {
    type: 'contact',
    label: 'Sarah Chen',
    subtitle: 'VP Engineering · Acme Corp',
    icon: 'SC',
    color: colors.chart3,
  },
  {
    type: 'contact',
    label: 'Sam Carter',
    subtitle: 'Sales Lead · BuildFast',
    icon: 'SC',
    color: colors.chart4,
  },
  {
    type: 'company',
    label: 'Startup.io',
    subtitle: '3 contacts',
    icon: '▣',
    color: colors.brand400,
  },
  {
    type: 'action',
    label: 'Add contact "Sarah"',
    subtitle: 'Create new contact',
    icon: '+',
    color: colors.action,
    kbd: '↵',
  },
];

const QUERY = 'Sarah';

export const CommandPalette: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Timeline:
  // 0–20:   App shell visible
  // 15–35:  ⌘K shortcut badge flashes, backdrop fades in
  // 30–50:  Palette slides down from top
  // 50–90:  Characters typed one by one (~8 frames each)
  // 90–140: Results cascade in (staggered)
  // 155–175: Hover highlight moves to first result
  // 165–180: Palette fades out (selection made)

  const shellOpacity = interpolate(frame, [0, 15], [0, 1], {
    extrapolateRight: 'clamp',
  });

  // ⌘K badge
  const kbdOpacity = interpolate(frame, [10, 20, 28, 38], [0, 1, 1, 0], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });
  const kbdScale =
    frame >= 10
      ? spring({
          frame: frame - 10,
          fps,
          config: { stiffness: 300, damping: 20 },
          from: 0.7,
          to: 1,
        })
      : 0.7;

  // Backdrop
  const backdropOpacity = interpolate(
    frame,
    [28, 45, 158, 175],
    [0, 0.35, 0.35, 0],
    {
      extrapolateRight: 'clamp',
      extrapolateLeft: 'clamp',
    }
  );

  // Palette
  const paletteOpacity = interpolate(frame, [32, 50, 155, 172], [0, 1, 1, 0], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });
  const paletteY =
    frame >= 32
      ? spring({
          frame: frame - 32,
          fps,
          config: { stiffness: 200, damping: 22 },
          from: -30,
          to: 0,
        })
      : -30;

  // Typing: 'S','a','r','a','h' — one char every 8 frames starting at frame 52
  const charsVisible = Math.min(
    QUERY.length,
    Math.max(0, Math.floor((frame - 52) / 8) + 1)
  );
  const typedQuery = QUERY.slice(0, charsVisible);

  // Cursor blink
  const cursorVisible = frame < 165 && Math.floor(frame / 8) % 2 === 0;

  // Results appear after typing is done-ish (frame 90+)
  const resultOpacity = (i: number) =>
    interpolate(frame, [90 + i * 12, 90 + i * 12 + 14], [0, 1], {
      extrapolateRight: 'clamp',
      extrapolateLeft: 'clamp',
    });
  const resultY = (i: number) =>
    frame >= 90 + i * 12
      ? spring({
          frame: frame - (90 + i * 12),
          fps,
          config: { stiffness: 160, damping: 18 },
          from: 10,
          to: 0,
        })
      : 10;

  // Hover highlight
  const hoverOpacity = interpolate(frame, [158, 168], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  // Category label
  const contactLabelOpacity = interpolate(frame, [90, 100], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });
  const actionLabelOpacity = interpolate(frame, [114, 124], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{ background: colors.background, fontFamily: fonts.sans }}
    >
      <AppShell activePage="contacts" opacity={shellOpacity}>
        {/* Background content hint */}
        <div style={{ padding: 20, opacity: shellOpacity * 0.6 }}>
          <div
            style={{
              fontSize: 18,
              fontWeight: 600,
              color: colors.primary,
              marginBottom: 8,
            }}
          >
            Contacts
          </div>
          <div style={{ fontSize: 12, color: colors.muted }}>3 contacts</div>
        </div>
      </AppShell>

      {/* ⌘K badge */}
      <div
        style={{
          position: 'absolute',
          top: '40%',
          left: '50%',
          transform: `translate(-50%, -50%) scale(${kbdScale})`,
          opacity: kbdOpacity,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          background: colors.primary,
          borderRadius: radius.md,
          padding: '10px 16px',
          boxShadow: `0 8px 32px ${colors.primary}50`,
        }}
      >
        <kbd
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: '#fff',
            fontFamily: fonts.sans,
          }}
        >
          ⌘K
        </kbd>
      </div>

      {/* Backdrop */}
      <AbsoluteFill
        style={{
          background: `rgba(9, 44, 76, ${backdropOpacity})`,
          backdropFilter:
            backdropOpacity > 0 ? `blur(${backdropOpacity * 6}px)` : undefined,
        }}
      />

      {/* Command Palette */}
      {frame >= 32 && frame < 180 && (
        <AbsoluteFill
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
            paddingTop: 120,
          }}
        >
          <div
            style={{
              width: 520,
              background: '#fff',
              borderRadius: radius.xl,
              boxShadow:
                '0 32px 96px rgba(9,44,76,0.22), 0 4px 16px rgba(9,44,76,0.1)',
              opacity: paletteOpacity,
              transform: `translateY(${paletteY}px)`,
              overflow: 'hidden',
              border: `1px solid ${colors.border}`,
            }}
          >
            {/* Search input row */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '14px 18px',
                borderBottom: `1px solid ${colors.border}`,
              }}
            >
              <span style={{ fontSize: 16, color: colors.muted }}>⌕</span>
              <div
                style={{
                  flex: 1,
                  fontSize: 15,
                  color: colors.primary,
                  fontWeight: 400,
                  minHeight: 22,
                }}
              >
                {typedQuery}
                {cursorVisible && (
                  <span
                    style={{
                      display: 'inline-block',
                      width: 2,
                      height: 16,
                      background: colors.primary,
                      marginLeft: 1,
                      verticalAlign: 'middle',
                    }}
                  />
                )}
              </div>
              {typedQuery.length > 0 && (
                <div
                  style={{
                    fontSize: 10,
                    color: colors.muted,
                    background: colors.surfaceSubtle,
                    borderRadius: radius.sm,
                    padding: '2px 6px',
                    border: `1px solid ${colors.border}`,
                  }}
                >
                  esc
                </div>
              )}
            </div>

            {/* Results */}
            {frame >= 90 && (
              <div style={{ paddingBlock: 8 }}>
                {/* Contacts group */}
                <div
                  style={{
                    paddingInline: 18,
                    paddingBottom: 4,
                    fontSize: 10,
                    fontWeight: 700,
                    color: colors.muted,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    opacity: contactLabelOpacity,
                  }}
                >
                  Contacts
                </div>

                {RESULTS.filter((r) => r.type === 'contact').map(
                  (result, i) => (
                    <div
                      key={result.label}
                      style={{
                        opacity: resultOpacity(i),
                        transform: `translateY(${resultY(i)}px)`,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        paddingInline: 18,
                        paddingBlock: 8,
                        background:
                          i === 0 && frame >= 158
                            ? `${colors.accent}${Math.round(hoverOpacity * 255)
                                .toString(16)
                                .padStart(2, '0')}`
                            : 'transparent',
                        borderLeft:
                          i === 0 && frame >= 158
                            ? `3px solid ${colors.chart3}`
                            : '3px solid transparent',
                      }}
                    >
                      <div
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: '50%',
                          background: result.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#fff',
                          flexShrink: 0,
                        }}
                      >
                        {result.icon}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: colors.primary,
                          }}
                        >
                          {result.label}
                        </div>
                        <div style={{ fontSize: 11, color: colors.muted }}>
                          {result.subtitle}
                        </div>
                      </div>
                      {i === 0 && frame >= 158 && (
                        <kbd
                          style={{
                            fontSize: 11,
                            color: colors.muted,
                            background: colors.surfaceSubtle,
                            border: `1px solid ${colors.border}`,
                            borderRadius: radius.sm,
                            padding: '2px 6px',
                            opacity: hoverOpacity,
                          }}
                        >
                          ↵
                        </kbd>
                      )}
                    </div>
                  )
                )}

                {/* Actions group */}
                <div
                  style={{
                    paddingInline: 18,
                    paddingTop: 8,
                    paddingBottom: 4,
                    fontSize: 10,
                    fontWeight: 700,
                    color: colors.muted,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    opacity: actionLabelOpacity,
                  }}
                >
                  Actions
                </div>

                {RESULTS.filter((r) => r.type !== 'contact').map(
                  (result, i) => (
                    <div
                      key={result.label}
                      style={{
                        opacity: resultOpacity(i + 2),
                        transform: `translateY(${resultY(i + 2)}px)`,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        paddingInline: 18,
                        paddingBlock: 8,
                      }}
                    >
                      <div
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: radius.md,
                          background: `${result.color}18`,
                          border: `1.5px solid ${result.color}40`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 14,
                          fontWeight: 700,
                          color: result.color,
                          flexShrink: 0,
                        }}
                      >
                        {result.icon}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: colors.primary,
                          }}
                        >
                          {result.label}
                        </div>
                        <div style={{ fontSize: 11, color: colors.muted }}>
                          {result.subtitle}
                        </div>
                      </div>
                      {result.kbd && (
                        <kbd
                          style={{
                            fontSize: 11,
                            color: colors.muted,
                            background: colors.surfaceSubtle,
                            border: `1px solid ${colors.border}`,
                            borderRadius: radius.sm,
                            padding: '2px 6px',
                          }}
                        >
                          {result.kbd}
                        </kbd>
                      )}
                    </div>
                  )
                )}
              </div>
            )}

            {/* Footer hint */}
            <div
              style={{
                padding: '8px 18px',
                borderTop: `1px solid ${colors.border}`,
                display: 'flex',
                gap: 16,
                opacity: contactLabelOpacity * 0.7,
              }}
            >
              {['↑↓ Navigate', '↵ Open', 'esc Close'].map((hint) => (
                <span key={hint} style={{ fontSize: 10, color: colors.muted }}>
                  {hint}
                </span>
              ))}
            </div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
