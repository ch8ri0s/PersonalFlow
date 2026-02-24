// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { BrandOverview as BrandOverviewComponent } from './DesignSystem/BrandOverview';
import { ColorPalette as ColorPaletteComponent } from './DesignSystem/ColorPalette';
import { GradientShowcase as GradientShowcaseComponent } from './DesignSystem/GradientShowcase';
import { TypographySamples as TypographySamplesComponent } from './DesignSystem/TypographySamples';
import { ButtonGuide as ButtonGuideComponent } from './DesignSystem/ButtonGuide';
import { FormFieldGuide as FormFieldGuideComponent } from './DesignSystem/FormFieldGuide';
import { IconGuide as IconGuideComponent } from './DesignSystem/IconGuide';
import { ComponentGallery as ComponentGalleryComponent } from './DesignSystem/ComponentGallery';
import { ThemeComparison as ThemeComparisonComponent } from './DesignSystem/ThemeComparison';

const meta: Meta = {
  title: 'Design System/Brand Guidelines',
  parameters: {
    layout: 'fullscreen',
  },
};

export default meta;

type Story = StoryObj;

export const BrandOverview: Story = {
  render: () => <BrandOverviewComponent />,
};

export const ColorPalette: Story = {
  render: () => <ColorPaletteComponent />,
};

export const Gradients: Story = {
  render: () => <GradientShowcaseComponent />,
};

export const Typography: Story = {
  render: () => <TypographySamplesComponent />,
};

export const Buttons: Story = {
  render: () => <ButtonGuideComponent />,
};

export const FormFields: Story = {
  render: () => <FormFieldGuideComponent />,
};

export const Iconography: Story = {
  render: () => <IconGuideComponent />,
};

export const Components: Story = {
  render: () => <ComponentGalleryComponent />,
};

export const ThemeComparison: Story = {
  render: () => <ThemeComparisonComponent />,
};
