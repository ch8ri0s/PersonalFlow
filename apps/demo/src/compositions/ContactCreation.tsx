/**
 * Sequence 2: Contact Creation
 * Shows the multi-step contact creation modal opening, fields appearing
 * sequentially, and the contact card landing in the contacts list.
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

// Helpers
const fadeIn = (frame: number, start: number, duration = 8) =>
  interpolate(frame, [start, start + duration], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

const slideUp = (frame: number, start: number, fps: number) =>
  spring({
    frame: frame - start,
    fps,
    config: { stiffness: 120, damping: 18 },
    from: 20,
    to: 0,
  });

// ── Sub-components ─────────────────────────────────────────────────────────

interface FieldRowProps {
  label: string;
  value: string;
  opacity: number;
  translateY: number;
  filled?: boolean;
}

const FieldRow: React.FC<FieldRowProps> = ({
  label,
  value,
  opacity,
  translateY,
  filled = false,
}) => (
  <div
    style={{
      opacity,
      transform: `translateY(${translateY}px)`,
      marginBottom: 12,
    }}
  >
    <div
      style={{
        fontSize: 11,
        fontWeight: 600,
        color: colors.muted,
        marginBottom: 4,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
      }}
    >
      {label}
    </div>
    <div
      style={{
        height: 36,
        borderRadius: radius.md,
        border: `1.5px solid ${filled ? colors.primary : colors.border}`,
        background: filled ? colors.brand50 : colors.surfaceSubtle,
        display: 'flex',
        alignItems: 'center',
        paddingInline: 12,
        fontSize: 13,
        color: filled ? colors.primary : colors.muted,
        fontFamily: fonts.sans,
      }}
    >
      {filled ? value : ''}
    </div>
  </div>
);

interface ContactCardProps {
  opacity: number;
  translateY: number;
  name: string;
  title: string;
  company: string;
  isNew?: boolean;
}

const ContactCard: React.FC<ContactCardProps> = ({
  opacity,
  translateY,
  name,
  title,
  company,
  isNew = false,
}) => (
  <div
    style={{
      opacity,
      transform: `translateY(${translateY}px)`,
      display: 'flex',
      alignItems: 'center',
      gap: 12,
      padding: '10px 16px',
      background: isNew ? colors.tintContact : 'transparent',
      borderBottom: `1px solid ${colors.border}`,
      borderLeft: isNew
        ? `3px solid ${colors.chart3}`
        : '3px solid transparent',
    }}
  >
    {/* Avatar */}
    <div
      style={{
        width: 36,
        height: 36,
        borderRadius: '50%',
        background: isNew ? colors.chart3 : colors.brand200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 13,
        fontWeight: 700,
        color: '#fff',
        flexShrink: 0,
      }}
    >
      {name
        .split(' ')
        .map((n) => n[0])
        .join('')}
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: colors.primary }}>
        {name}
      </div>
      <div style={{ fontSize: 11, color: colors.muted }}>
        {title} · {company}
      </div>
    </div>
    {isNew && (
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: colors.chart3,
          background: `${colors.chart3}20`,
          borderRadius: radius.sm,
          paddingInline: 6,
          paddingBlock: 2,
          letterSpacing: '0.04em',
        }}
      >
        NEW
      </div>
    )}
  </div>
);

// ── Main composition ────────────────────────────────────────────────────────

export const ContactCreation: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Timeline (frames at 30fps):
  // 0-20:   App shell fades in
  // 20-40:  Modal overlay + dialog appear
  // 40-55:  Step 1 header appears
  // 50-60:  First Name field
  // 60-70:  Last Name field
  // 70-80:  Email field
  // 80-90:  Company field
  // 95-115: "Next" button highlight, modal transitions to step 2
  // 115-130: Tags/role fields appear
  // 140-160: Modal closes
  // 155-180: New contact card slides into list

  const shellOpacity = fadeIn(frame, 0, 20);

  // Modal backdrop
  const backdropOpacity = interpolate(
    frame,
    [20, 40, 140, 155],
    [0, 0.4, 0.4, 0],
    {
      extrapolateRight: 'clamp',
      extrapolateLeft: 'clamp',
    }
  );

  // Modal panel
  const modalOpacity = interpolate(frame, [25, 45, 135, 150], [0, 1, 1, 0], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });
  const modalY = spring({
    frame: frame - 25,
    fps,
    config: { stiffness: 150, damping: 20 },
    from: 40,
    to: 0,
  });
  const modalScale = interpolate(frame, [25, 45], [0.95, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  // Field appearances
  const field1Opacity = fadeIn(frame, 50, 10);
  const field2Opacity = fadeIn(frame, 62, 10);
  const field3Opacity = fadeIn(frame, 74, 10);
  const field4Opacity = fadeIn(frame, 86, 10);

  const field1Y = frame >= 50 ? slideUp(frame, 50, fps) : 20;
  const field2Y = frame >= 62 ? slideUp(frame, 62, fps) : 20;
  const field3Y = frame >= 74 ? slideUp(frame, 74, fps) : 20;
  const field4Y = frame >= 86 ? slideUp(frame, 86, fps) : 20;

  // Step 2 (tags)
  const step2Opacity = fadeIn(frame, 115, 12);
  const tag1Opacity = fadeIn(frame, 120, 8);
  const tag2Opacity = fadeIn(frame, 126, 8);
  const tag3Opacity = fadeIn(frame, 132, 8);

  // Next button
  const nextBtnOpacity = fadeIn(frame, 92, 8);
  const nextBtnGlow = interpolate(frame, [92, 100, 108], [0, 1, 0.6], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  // Save button (step 2)
  const saveBtnOpacity = fadeIn(frame, 138, 8);

  // New contact card in list
  const newCardOpacity = fadeIn(frame, 155, 12);
  const newCardY =
    frame >= 155
      ? spring({
          frame: frame - 155,
          fps,
          config: { stiffness: 120, damping: 18 },
          from: -20,
          to: 0,
        })
      : -20;

  const isStep2 = frame >= 115 && frame < 150;
  const step1Opacity = interpolate(frame, [108, 118], [1, 0], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  const tags = ['Prospect', 'Tech', 'Decision Maker'];
  const tagOpacities = [tag1Opacity, tag2Opacity, tag3Opacity];
  const tagColors = [colors.chart3, colors.chart4, colors.action];

  return (
    <AbsoluteFill style={{ background: colors.background }}>
      <AppShell activePage="contacts" opacity={shellOpacity}>
        {/* Contacts list (background) */}
        <div style={{ padding: 20, fontFamily: fonts.sans }}>
          <div
            style={{
              fontSize: 18,
              fontWeight: 600,
              color: colors.primary,
              marginBottom: 16,
            }}
          >
            Contacts
          </div>

          {/* Existing rows */}
          <div
            style={{
              background: '#fff',
              border: `1px solid ${colors.border}`,
              borderRadius: radius.lg,
              overflow: 'hidden',
            }}
          >
            {[
              {
                name: 'Sarah Chen',
                title: 'VP Engineering',
                company: 'Acme Corp',
              },
              { name: 'Marcus Webb', title: 'CEO', company: 'TechVentures' },
              {
                name: 'Priya Nair',
                title: 'Head of Product',
                company: 'Startup.io',
              },
            ].map((c) => (
              <ContactCard
                key={c.name}
                {...c}
                opacity={shellOpacity}
                translateY={0}
              />
            ))}

            {/* New contact appearing */}
            <ContactCard
              name="Jordan Lee"
              title="CTO"
              company="BuildFast"
              opacity={newCardOpacity}
              translateY={newCardY}
              isNew
            />
          </div>
        </div>
      </AppShell>

      {/* Modal backdrop */}
      <AbsoluteFill
        style={{
          background: `rgba(9, 44, 76, ${backdropOpacity})`,
          backdropFilter:
            backdropOpacity > 0 ? `blur(${backdropOpacity * 4}px)` : undefined,
        }}
      />

      {/* Modal */}
      {frame >= 25 && frame < 160 && (
        <AbsoluteFill
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 460,
              background: '#fff',
              borderRadius: radius.xl,
              boxShadow:
                '0 24px 80px rgba(9,44,76,0.18), 0 4px 16px rgba(9,44,76,0.08)',
              opacity: modalOpacity,
              transform: `translateY(${modalY}px) scale(${modalScale})`,
              overflow: 'hidden',
              fontFamily: fonts.sans,
            }}
          >
            {/* Modal header */}
            <div
              style={{
                padding: '20px 24px 16px',
                borderBottom: `1px solid ${colors.border}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: 16,
                    fontWeight: 600,
                    color: colors.primary,
                  }}
                >
                  Add Contact
                </div>
                <div
                  style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}
                >
                  {isStep2
                    ? 'Step 2 of 2 — Tags & Role'
                    : 'Step 1 of 2 — Basic Info'}
                </div>
              </div>
              {/* Step dots */}
              <div style={{ display: 'flex', gap: 6 }}>
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: (isStep2 ? i <= 1 : i === 0)
                        ? colors.primary
                        : colors.border,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Step 1 content */}
            <div
              style={{
                padding: 24,
                opacity: step1Opacity,
                display: isStep2 ? 'none' : 'block',
              }}
            >
              <FieldRow
                label="First Name"
                value="Jordan"
                opacity={field1Opacity}
                translateY={field1Y}
                filled={frame >= 58}
              />
              <FieldRow
                label="Last Name"
                value="Lee"
                opacity={field2Opacity}
                translateY={field2Y}
                filled={frame >= 70}
              />
              <FieldRow
                label="Email"
                value="jordan@buildfast.io"
                opacity={field3Opacity}
                translateY={field3Y}
                filled={frame >= 82}
              />
              <FieldRow
                label="Company"
                value="BuildFast"
                opacity={field4Opacity}
                translateY={field4Y}
                filled={frame >= 94}
              />
            </div>

            {/* Step 2 content */}
            {isStep2 && (
              <div style={{ padding: 24, opacity: step2Opacity }}>
                <div
                  style={{
                    fontSize: 12,
                    color: colors.muted,
                    marginBottom: 12,
                  }}
                >
                  Select tags to categorize this contact
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {tags.map((tag, i) => (
                    <div
                      key={tag}
                      style={{
                        opacity: tagOpacities[i],
                        paddingInline: 12,
                        paddingBlock: 6,
                        borderRadius: radius.lg,
                        background: `${tagColors[i]}18`,
                        border: `1.5px solid ${tagColors[i]}`,
                        fontSize: 12,
                        fontWeight: 600,
                        color: tagColors[i],
                      }}
                    >
                      {tag}
                    </div>
                  ))}
                </div>

                <FieldRow
                  label="Job Title"
                  value="CTO"
                  opacity={tag2Opacity}
                  translateY={0}
                  filled
                />
              </div>
            )}

            {/* Modal footer */}
            <div
              style={{
                padding: '16px 24px',
                borderTop: `1px solid ${colors.border}`,
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
              }}
            >
              <div
                style={{
                  height: 36,
                  paddingInline: 16,
                  borderRadius: radius.md,
                  border: `1px solid ${colors.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 13,
                  color: colors.muted,
                }}
              >
                Cancel
              </div>
              <div
                style={{
                  height: 36,
                  paddingInline: 20,
                  borderRadius: radius.md,
                  background: isStep2 ? colors.success : colors.action,
                  boxShadow: isStep2
                    ? `0 0 ${saveBtnOpacity * 16}px ${colors.success}60`
                    : `0 0 ${nextBtnGlow * 16}px ${colors.action}60`,
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 13,
                  fontWeight: 600,
                  color: '#fff',
                  opacity: isStep2 ? saveBtnOpacity : nextBtnOpacity,
                }}
              >
                {isStep2 ? '✓ Save Contact' : 'Next →'}
              </div>
            </div>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
