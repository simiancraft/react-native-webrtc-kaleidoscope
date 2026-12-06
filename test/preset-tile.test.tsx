// The tile's thumbnail must fill the tile for BOTH source kinds. A string URI
// has no intrinsic size; a bundled asset (a `require()` number) does, and React
// Native prepends that size to the image's style, where it beats inset-only
// positioning. The thumbnail style therefore has to state width and height.

import { describe, expect, mock, test } from 'bun:test';
import type { ReactElement, ReactNode } from 'react';

mock.module('react-native', () => ({
  Image: 'Image',
  Pressable: 'Pressable',
  Text: 'Text',
  View: 'View',
  StyleSheet: { create: <T,>(styles: T): T => styles },
}));

const { PresetTile } = await import('../src/components/preset-tile');

type AnyProps = Record<string, unknown>;
type RenderChildren = (state: { pressed: boolean }) => ReactElement<{ children: ReactNode }>;

function thumbnailOf(uri: string | number | undefined): ReactElement<AnyProps> | undefined {
  const tile = PresetTile({ label: 'Tile', uri, selected: false, onPress: () => {} });
  const children = (tile as ReactElement<{ children: RenderChildren }>).props.children;
  const rendered = children({ pressed: false }).props.children;
  const nodes = (Array.isArray(rendered) ? rendered : [rendered]) as ReactNode[];
  return nodes.find(
    (node): node is ReactElement<AnyProps> =>
      typeof node === 'object' && node !== null && 'type' in node && node.type === 'Image',
  );
}

describe('PresetTile thumbnail', () => {
  test.each([
    ['a bundled asset module id', 7],
    ['a URI string', 'asset:///images/clouds-thumb.webp'],
  ])('fills the tile for %s', (_kind, uri) => {
    const image = thumbnailOf(uri);
    expect(image).toBeDefined();
    expect(image?.props.style).toMatchObject({
      position: 'absolute',
      width: '100%',
      height: '100%',
    });
    expect(image?.props.resizeMode).toBe('cover');
  });

  test('passes a module id through as the source and wraps a string as { uri }', () => {
    expect(thumbnailOf(7)?.props.source).toBe(7);
    expect(thumbnailOf('file:///x.webp')?.props.source).toEqual({ uri: 'file:///x.webp' });
  });

  test('renders no image when there is no thumbnail', () => {
    expect(thumbnailOf(undefined)).toBeUndefined();
  });
});
