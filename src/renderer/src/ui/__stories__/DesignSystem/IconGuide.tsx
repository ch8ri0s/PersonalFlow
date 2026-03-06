/* eslint-disable max-lines-per-function */
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  ChevronDown,
  ChevronRight,
  ArrowLeft,
  X,
  Plus,
  Edit2,
  Search,
  Check,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Info,
  Settings,
  User,
  Users,
  Building2,
  Mail,
  Phone,
  Calendar,
  Star,
  Trash2,
  Download,
  Upload,
  Filter,
  MoreHorizontal,
  ExternalLink,
  Copy,
  Eye,
  EyeOff,
} from 'lucide-react';

interface IconDisplayProps {
  icon: React.ReactNode;
  name: string;
}

const IconDisplay: React.FC<IconDisplayProps> = ({ icon, name }) => (
  <div
    className="flex flex-col items-center gap-2 p-3 rounded-lg"
    style={{ background: 'var(--secondary)' }}
  >
    <div style={{ color: 'var(--foreground)' }}>{icon}</div>
    <p
      className="text-[10px] font-mono"
      style={{ color: 'var(--muted-foreground)' }}
    >
      {name}
    </p>
  </div>
);

export const IconGuide: React.FC = () => (
  <div className="p-8 max-w-5xl mx-auto space-y-12">
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 07
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Iconography
      </h1>
      <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
        PersonalFLOW uses <strong>Lucide React</strong> as its icon library. All
        icons are SVG-based, customizable, and accessible.
      </p>
    </div>

    {/* Navigation Icons */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Navigation
      </h3>
      <div className="grid grid-cols-8 gap-3">
        <IconDisplay icon={<ChevronDown size={20} />} name="ChevronDown" />
        <IconDisplay icon={<ChevronRight size={20} />} name="ChevronRight" />
        <IconDisplay icon={<ArrowLeft size={20} />} name="ArrowLeft" />
        <IconDisplay icon={<X size={20} />} name="X" />
        <IconDisplay icon={<ExternalLink size={20} />} name="ExternalLink" />
        <IconDisplay
          icon={<MoreHorizontal size={20} />}
          name="MoreHorizontal"
        />
      </div>
    </div>

    {/* Action Icons */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Actions
      </h3>
      <div className="grid grid-cols-8 gap-3">
        <IconDisplay icon={<Plus size={20} />} name="Plus" />
        <IconDisplay icon={<Edit2 size={20} />} name="Edit2" />
        <IconDisplay icon={<Search size={20} />} name="Search" />
        <IconDisplay icon={<Check size={20} />} name="Check" />
        <IconDisplay icon={<Trash2 size={20} />} name="Trash2" />
        <IconDisplay icon={<Download size={20} />} name="Download" />
        <IconDisplay icon={<Upload size={20} />} name="Upload" />
        <IconDisplay icon={<Filter size={20} />} name="Filter" />
        <IconDisplay icon={<Copy size={20} />} name="Copy" />
        <IconDisplay icon={<Eye size={20} />} name="Eye" />
        <IconDisplay icon={<EyeOff size={20} />} name="EyeOff" />
      </div>
    </div>

    {/* Status Icons */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Status
      </h3>
      <div className="grid grid-cols-8 gap-3">
        <div
          className="flex flex-col items-center gap-2 p-3 rounded-lg"
          style={{ background: 'var(--secondary)' }}
        >
          <AlertTriangle size={20} style={{ color: '#d97706' }} />
          <p
            className="text-[10px] font-mono"
            style={{ color: 'var(--muted-foreground)' }}
          >
            Warning
          </p>
        </div>
        <div
          className="flex flex-col items-center gap-2 p-3 rounded-lg"
          style={{ background: 'var(--secondary)' }}
        >
          <CheckCircle size={20} style={{ color: '#16a34a' }} />
          <p
            className="text-[10px] font-mono"
            style={{ color: 'var(--muted-foreground)' }}
          >
            Success
          </p>
        </div>
        <div
          className="flex flex-col items-center gap-2 p-3 rounded-lg"
          style={{ background: 'var(--secondary)' }}
        >
          <XCircle size={20} style={{ color: '#dc2626' }} />
          <p
            className="text-[10px] font-mono"
            style={{ color: 'var(--muted-foreground)' }}
          >
            Error
          </p>
        </div>
        <div
          className="flex flex-col items-center gap-2 p-3 rounded-lg"
          style={{ background: 'var(--secondary)' }}
        >
          <Info size={20} style={{ color: '#1E3D59' }} />
          <p
            className="text-[10px] font-mono"
            style={{ color: 'var(--muted-foreground)' }}
          >
            Info
          </p>
        </div>
      </div>
    </div>

    {/* Entity Icons */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Entity Types
      </h3>
      <div className="grid grid-cols-8 gap-3">
        <IconDisplay icon={<User size={20} />} name="Contact" />
        <IconDisplay icon={<Users size={20} />} name="Contacts" />
        <IconDisplay icon={<Building2 size={20} />} name="Company" />
        <IconDisplay icon={<Mail size={20} />} name="Email" />
        <IconDisplay icon={<Phone size={20} />} name="Phone" />
        <IconDisplay icon={<Calendar size={20} />} name="Meeting" />
        <IconDisplay icon={<Star size={20} />} name="Favorite" />
        <IconDisplay icon={<Settings size={20} />} name="Settings" />
      </div>
    </div>

    {/* Sizing Guide */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Sizing Guide
      </h3>
      <div
        className="flex items-end gap-8 p-6 rounded-xl"
        style={{
          background: 'var(--secondary)',
          border: '1px solid var(--border)',
        }}
      >
        <div className="flex flex-col items-center gap-2">
          <Search size={14} style={{ color: 'var(--foreground)' }} />
          <p
            className="text-[10px] font-mono"
            style={{ color: 'var(--muted-foreground)' }}
          >
            14px (3.5)
          </p>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Search size={16} style={{ color: 'var(--foreground)' }} />
          <p
            className="text-[10px] font-mono"
            style={{ color: 'var(--muted-foreground)' }}
          >
            16px (4)
          </p>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Search size={20} style={{ color: 'var(--foreground)' }} />
          <p
            className="text-[10px] font-mono"
            style={{ color: 'var(--muted-foreground)' }}
          >
            20px (5)
          </p>
        </div>
        <div className="flex flex-col items-center gap-2">
          <Search size={24} style={{ color: 'var(--foreground)' }} />
          <p
            className="text-[10px] font-mono"
            style={{ color: 'var(--muted-foreground)' }}
          >
            24px (6)
          </p>
        </div>
      </div>
    </div>

    {/* Icon + Text Pairing */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Icon + Text Pairing
      </h3>
      <div className="space-y-3">
        <div
          className="flex items-center gap-2 text-sm"
          style={{ color: 'var(--foreground)' }}
        >
          <Plus size={16} /> <span>Add Contact</span>
        </div>
        <div
          className="flex items-center gap-2 text-sm"
          style={{ color: 'var(--foreground)' }}
        >
          <Search size={16} /> <span>Search contacts...</span>
        </div>
        <div
          className="flex items-center gap-2 text-sm"
          style={{ color: '#dc2626' }}
        >
          <Trash2 size={16} /> <span>Delete permanently</span>
        </div>
        <div
          className="flex items-center gap-2 text-sm"
          style={{ color: '#16a34a' }}
        >
          <CheckCircle size={16} /> <span>Contact saved successfully</span>
        </div>
      </div>
    </div>

    {/* Do's and Don'ts */}
    <div className="space-y-4">
      <h3
        className="text-lg font-semibold"
        style={{ color: 'var(--foreground)' }}
      >
        Guidelines
      </h3>
      <div className="grid grid-cols-2 gap-6">
        <div
          className="rounded-xl p-5 space-y-3"
          style={{
            background: 'color-mix(in oklab, #16a34a 5%, var(--card))',
            border: '1px solid color-mix(in oklab, #16a34a 20%, var(--border))',
          }}
        >
          <p className="text-sm font-semibold" style={{ color: '#16a34a' }}>
            Do
          </p>
          <ul
            className="text-sm space-y-2"
            style={{ color: 'var(--foreground)' }}
          >
            <li>
              Use{' '}
              <code
                className="text-xs font-mono px-1 rounded"
                style={{ background: 'var(--secondary)' }}
              >
                aria-hidden=&quot;true&quot;
              </code>{' '}
              on decorative icons
            </li>
            <li>
              Add{' '}
              <code
                className="text-xs font-mono px-1 rounded"
                style={{ background: 'var(--secondary)' }}
              >
                aria-label
              </code>{' '}
              on icon-only buttons
            </li>
            <li>Inherit color from parent text element</li>
            <li>Use consistent sizes within a context</li>
          </ul>
        </div>
        <div
          className="rounded-xl p-5 space-y-3"
          style={{
            background: 'color-mix(in oklab, #dc2626 5%, var(--card))',
            border: '1px solid color-mix(in oklab, #dc2626 20%, var(--border))',
          }}
        >
          <p className="text-sm font-semibold" style={{ color: '#dc2626' }}>
            Don&apos;t
          </p>
          <ul
            className="text-sm space-y-2"
            style={{ color: 'var(--foreground)' }}
          >
            <li>Use icons without text labels in main navigation</li>
            <li>Mix icon libraries (stick to Lucide)</li>
            <li>Use color as the only meaning indicator</li>
            <li>Scale icons below 14px or above 24px in UI</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
);
