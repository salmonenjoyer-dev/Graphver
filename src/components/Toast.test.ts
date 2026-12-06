import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Toast } from './Toast';

function toast(message: string): Document {
  return new DOMParser().parseFromString(renderToStaticMarkup(createElement(Toast, { message })), 'text/html');
}

describe('Toast', () => {
  it('shows the message without competing with the render live region', () => {
    const doc = toast('Share link copied');
    const element = doc.querySelector('.toast');

    expect(element?.textContent).toContain('Share link copied');
    expect(element?.getAttribute('role')).toBeNull();
    expect(element?.hasAttribute('aria-live')).toBe(false);
    expect(doc.querySelector('[role="status"]')).toBeNull();
    expect(doc.querySelector('[aria-live]')).toBeNull();
  });
});
