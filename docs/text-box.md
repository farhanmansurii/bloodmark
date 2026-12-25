# What we tested in the text box

`packages/text/browser` holds the tests. `npm run test:browser` runs them on your computer.

| Browser | Version | State |
|---|---|---|
| Chrome and Edge (Chromium) | 161 | tested by a program, on Linux |
| Firefox | 162 | tested by a program, on Linux |
| Safari (Mac, iPhone, iPad) | | **not tested yet** |
| Chrome on Android | | **not tested yet** |

| Way to write | State |
|---|---|
| Keyboard, mouse, undo, copy and paste | tested in both |
| Paste from Google Docs, Word, a web page and plain text | tested with text in the form that these programs write |
| Letters made of several keys, such as Japanese or Hindi | tested in Chromium with a made-up keyboard, not with a real one |
| Phone keyboards, speech, automatic correction | **not tested yet** |
| Screen readers | names and roles are tested, no real screen reader yet |

## Try it on your device

If you have a device from the "not tested" lines, this takes three minutes. [Tell us](https://github.com/farhanmansurii/bloodmark/issues) what went wrong, with the device and its browser.

1. Write two lines, make a word bold and make the second line a list.
2. Press Enter twice at the end of the list. The list ends.
3. Accept a word that the keyboard suggests in the middle of a line. The word stands there once.
4. Write a word in Hindi, Japanese or Chinese, when your keyboard can.
5. Undo everything, then redo it.
6. Paste a part of a web page.
7. With a screen reader, go to the box. It says the label, and it says "heading" and "list" where they are.
8. Make the PDF. It says what the box says.
