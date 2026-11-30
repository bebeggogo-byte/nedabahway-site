#!/usr/bin/env python3
"""List every slide's images together with all text and teacher notes on that slide,
as a Markdown checklist for the content fact gate (.claude/rules/edu/content-fact-gate.md).

usage: python3 scripts/edu_deck_audit.py path/to/deck.html > audit.md
Works on plain decks (<section class="slide" data-n="...">). For password-locked decks,
run it on the plain source before encryption.
"""
import html
import re
import sys
from html.parser import HTMLParser


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self.skip = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ('style', 'script'):
            self.skip += 1

    def handle_endtag(self, tag):
        if tag in ('style', 'script'):
            self.skip -= 1

    def handle_data(self, d):
        if not self.skip and d.strip():
            self.parts.append(d.strip())


def main(path):
    s = open(path, encoding='utf-8').read()
    slides = re.findall(r'<section class="slide[^"]*"[^>]*>.*?</section>', s, re.S)
    if not slides:
        sys.exit('no <section class="slide"> found (locked deck? run on the plain source)')
    print('# Content fact gate - %s\n' % path)
    print('Open every image below and check each claim on the same slide against what is visible.\n')
    n_img = 0
    for i, sec in enumerate(slides, 1):
        imgs = re.findall(r'(?:src|poster)="([^"]+\.(?:jpe?g|png|webp|gif|mp4))"', sec)
        imgs += re.findall(r'url\(([^)]+\.(?:jpe?g|png|webp))\)', sec)
        if not imgs:
            continue
        n_img += 1
        note = html.unescape((re.search(r'data-n="([^"]*)"', sec) or [None, ''])[1])
        cls = re.search(r'class="slide ([^"]*)"', sec).group(1)
        t = Text()
        t.feed(sec)
        print('## Slide %d (%s)\n' % (i, cls))
        for im in dict.fromkeys(imgs):
            print('- [ ] image: `%s`' % im)
        print('- text: ' + ' / '.join(t.parts))
        if note:
            print('- notes: ' + note)
        print('- finding: \n')
    print('\n%d of %d slides carry images.' % (n_img, len(slides)))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
