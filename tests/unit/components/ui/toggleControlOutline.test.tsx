/**
 * @vitest-environment happy-dom
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '../../../../src/utils/test-utils';
import '@testing-library/jest-dom';
import { Checkbox } from '../../../../src/renderer/src/ui/shadcn/checkbox';
import {
  RadioGroup,
  RadioGroupItem,
} from '../../../../src/renderer/src/ui/RadioGroup';
import {
  RadioGroup as ShadcnRadioGroup,
  RadioGroupItem as ShadcnRadioGroupItem,
} from '../../../../src/renderer/src/ui/shadcn/radio-group';

// `--input` is transparent in the light theme (text fields are told apart by
// their fill). A checkbox or radio has only its outline, so it must not use
// that token or the unchecked control vanishes on a light surface.
describe('toggle control outline', () => {
  it('draws the unchecked checkbox with a visible border token', () => {
    render(<Checkbox aria-label="Done" />);
    const box = screen.getByRole('checkbox', { name: 'Done' });
    expect(box).toHaveClass('border-muted-foreground');
    expect(box).not.toHaveClass('border-input');
  });

  it('draws the unchecked radio button with a visible border token', () => {
    render(
      <RadioGroup value="a">
        <RadioGroupItem value="b" aria-label="Option B" />
      </RadioGroup>
    );
    const radio = screen.getByRole('radio', { name: 'Option B' });
    expect(radio).toHaveClass('border-muted-foreground');
    expect(radio).not.toHaveClass('border-input');
  });

  it('draws the shadcn radio indicator with a visible border token', () => {
    const { container } = render(
      <ShadcnRadioGroup name="choice" value="a">
        <ShadcnRadioGroupItem value="b" id="choice-b" />
      </ShadcnRadioGroup>
    );
    const indicator = container.querySelector('label[for="choice-b"]');
    expect(indicator).toHaveClass('border-muted-foreground');
    expect(indicator).not.toHaveClass('border-input');
  });
});
