/* ── the pages of the Orison exchange, in the autumn of 1984: files like the others ── */
const foot = `<HR>
<A HREF="INDEX.HTM">Front page</A> - <A HREF="HELP.HTM">Help</A>`;
export const PAGES: Record<string, string> = {
  'WEB/LOGO.ICN': `................
..ssssssssssss..
.ss##########ss.
.s############s.
.s##c#####yy##s.
.s#c#c###yyyy#s.
.sc###c##yyyy#s.
.s#####c##yy##s.
.s######cccccc..
.ss##########ss.
..ssssssssssss..
.....ssssss.....`,
  'WEB/INDEX.HTM': `<TITLE>The Orison Exchange</TITLE>
<CENTER>
<IMG SRC="LOGO.ICN" WIDTH=128 HEIGHT=72 ALT="A tube">
<H1>The Orison Exchange</H1>
Dial 555-1984, day or night. 212 lines, all of them busy at nine.
</CENTER>

<H2>Tonight</H2>
<UL>
<LI><A HREF="NEWS.HTM">The Wire</A>: a snowstorm, a chess match and a
missing satellite
<LI><A HREF="ADS.HTM">Small ads</A>: 14 new ones since yesterday
<LI><A HREF="CLUB.HTM">Users' club</A>: we meet on Thursday, bring a disk
<LI><A HREF="LETTERS.HTM">Letters</A>: "My cat has learned Ctrl+C"
</UL>

<H2>Orison Data Machines</H2>
<UL>
<LI><A HREF="ORISON.HTM">The ORISON-16</A>, and what it costs
<LI><A HREF="SUPPORT.HTM">Your monitor and you</A>
</UL>

<H2>Yours</H2>
<UL>
<LI><A HREF="MAKE.HTM">Make a page</A> in ten minutes
<LI><A HREF="MARKS.HTM">Your bookmarks</A>
<LI><A HREF="HELP.HTM">How to get around</A>, and how to leave 1984
</UL>
<HR>
<CENTER>These pages are files in C:\\WEB. EDIT them.</CENTER>`,
  'WEB/NEWS.HTM': `<TITLE>The Wire</TITLE>
<H1>The Wire</H1>
Thursday 22 November 1984, evening edition

<H2>Snow stops the northern line</H2>
<P>Forty centimetres fell between midnight and noon. Trains wait at Halden
Junction, where the station master has opened the buffet and, passengers
say, the good cupboard behind it. The line should be clear by Saturday.

<H2>A satellite goes missing, then calls home</H2>
<P>The weather satellite Petrel 2 was silent for nineteen hours. It came
back on its own, with a full tape of pictures of the wrong side of the
Earth. "We asked it where it had been," says the control room. "It sent us
clouds."

<H2>Man against machine: still even</H2>
<P>After six games, the chess program of the Varn Institute and the
champion of the city have three points each. The program thinks for two
minutes a move. The champion thinks it is cheating: the operator was seen
<EM>blowing on the memory boards</EM>.

<H2>In short</H2>
<TABLE>
<TR><TH>Where<TH>What
<TR><TD>Post office<TD>Letters sent by computer will be printed, put in an
envelope and delivered by a person.
<TR><TD>Harbour<TD>The foghorn is back. So are the letters about the foghorn.
<TR><TD>Schools<TD>Every class gets one computer. Every computer gets thirty
pupils.
</TABLE>
${foot}`,
  'WEB/ADS.HTM': `<TITLE>Small ads</TITLE>
<H1>Small ads</H1>
<P>Free for members. Ads stay for two weeks, or until somebody phones.

<H2>For sale</H2>
<DL>
<DT>Monitor, 14 inch, amber
<DD>Very good picture. A ghost of a spreadsheet in the lower left corner,
which you stop seeing after a week. 60 or a bicycle. <B>Box 114</B>
<DT>300 floppy disks
<DD>Formatted once, by mistake. Contents unknown, including to me.
<B>Box 87</B>
<DT>Modem, 300 baud
<DD>I have bought a faster one and now read slower than it does. 25.
<B>Box 121</B>
<DT>Dot matrix printer
<DD>Works perfectly. Sold because of the neighbours. <B>Box 9</B>
</DL>

<H2>Wanted</H2>
<DL>
<DT>The letter E
<DD>for an Orison k yboard. Th r st is fin . <B>Box 66</B>
<DT>Somebody who finished THE CAVES OF UMBER
<DD>What do you do with the lamp? <B>Box 30</B>
<DT>Page 41
<DD>of the June issue. My listing stops at line 2210. <B>Box 58</B>
</DL>

<H2>Lost</H2>
<DL>
<DT>One program
<DD>Last seen on a disk marked BLANK. <B>Box 87</B>, see above
</DL>
${foot}`,
  'WEB/CLUB.HTM': `<TITLE>Orison Users' Club</TITLE>
<H1>Users' club</H1>
<P>Every Thursday at eight, above the bicycle shop. Members bring their
machine, or their questions. The stairs are steep: a monitor weighs fourteen
kilos going up and thirty coming down.

<H2>On Thursday</H2>
<OL>
<LI>Ada shows how her drawing program fills a shape without spilling
<LI>Swapping disks: <STRONG>your own programs only</STRONG>
<LI>Vote: should the coffee machine be connected to the serial port?
</OL>

<H2>Tip of the month</H2>
<P>Three lines, and the screen looks after itself:
<PRE>
10 COLOR 11
20 PRINT CHR$(9585+INT(RND(1)*2));
30 GOTO 20
</PRE>
<P>There is a longer list in <A HREF="..\\BASIC\\">C:\\BASIC</A>. Type RUN and
the name of one of them at the prompt.

<H2>Best scores</H2>
<TABLE>
<TR><TH>Game<TH>Score<TH>Who
<TR><TD>SNAKE<TD>214<TD>Mirko, who no longer comes on Tuesdays
<TR><TD>LANDER<TD>1 280<TD>Ines, with a broken arrow key
<TR><TD>BRICKS<TD>9 940<TD>the cat of the bicycle shop
</TABLE>
${foot}`,
  'WEB/LETTERS.HTM': `<TITLE>Letters</TITLE>
<H1>Letters</H1>
<BLOCKQUOTE>My cat has learned Ctrl+C. She only does it during long
listings. Can the key be moved?</BLOCKQUOTE>
<P><B>The exchange answers:</B> the key, no. We are told that a warm
monitor on the other side of the desk works in most cases.

<BLOCKQUOTE>I left my machine on all weekend, and now the word READY
follows me everywhere, even on a black screen.</BLOCKQUOTE>
<P><B>The exchange answers:</B> it is burned into the phosphor. See
<A HREF="SUPPORT.HTM#burn">Your monitor and you</A>. For the weekend, we
cannot help.

<BLOCKQUOTE>Is it true that one day there will be a computer in every
house, and that people will read the paper on it in bed?</BLOCKQUOTE>
<P><B>The exchange answers:</B> we have tried. It is very heavy.
${foot}`,
  'WEB/ORISON.HTM': `<TITLE>Orison Data Machines</TITLE>
<CENTER>
<IMG SRC="LOGO.ICN" WIDTH=128 HEIGHT=72 ALT="A tube">
<H1>ORISON-16</H1>
<EM>The computer that answers.</EM>
</CENTER>

<P>Sixteen bits. Sixteen colours. One of them is black, and we are proud of
it: look at our tube with the lights off.

<TABLE>
<TR><TH>Model<TH>Memory<TH>Screen<TH>Price
<TR><TD>16/A<TD>256 KB<TD>Green<TD>1 490
<TR><TD>16/C<TD>640 KB<TD>Sixteen colours<TD>2 390
<TR><TD>16/C with modem<TD>640 KB<TD>Sixteen colours<TD>2 690
<TR><TD>16/P<TD>256 KB<TD>Portable, 11 kilos<TD>2 990
</TABLE>

<H2>In the box</H2>
<UL>
<LI>A keyboard with springs. Your family will know when you are working.
<LI>A desktop with windows, and a mouse to move them
<LI>BASIC, a text editor, a paint box, a jukebox and four games
<LI>A manual of 412 pages, of which 9 are left blank intentionally
</UL>

<H2>About the modem</H2>
<P>Our engineers promise 56 000 bits per second. The telephone company says
that this is impossible. Both have been asked to put it in writing.
${foot}`,
  'WEB/SUPPORT.HTM': `<TITLE>Your monitor and you</TITLE>
<H1>Your monitor and you</H1>
<P>Most monitors that come back to us only needed one of these.

<TABLE>
<TR><TH>You see<TH>Do this
<TR><TD>Patches of colour<TD>Type DEGAUSS. Then move the loudspeaker.
<TR><TD>A picture that rolls<TD>Vertical hold, in MONITOR. Slapping the case
also works, and is not covered.
<TR><TD>Red and blue edges<TD>Convergence, in MONITOR
<TR><TD>Nothing<TD>Is it on? We ask because of last week.
</TABLE>

<H2><A NAME="burn">Burned phosphor</A></H2>
<P>A picture that stays for days leaves its mark for good. Type BLANK when
you go to lunch. A mark cannot be removed; it can be put to use, by always
working on the same thing.

<H2>Dust</H2>
<P>The glass is charged, and dust likes it. Wipe with a dry cloth when the
machine is off. You will hear a crackle: it is thanking you.

<P>The workshop's own notes are in <A HREF="..\\SERVICE.TXT">SERVICE.TXT</A>.
The list of phosphors is in <A HREF="..\\PHOSPHOR.TXT">PHOSPHOR.TXT</A>.
${foot}`,
  'WEB/MAKE.HTM': `<TITLE>Make a page</TITLE>
<H1>Make a page</H1>
<P>A page is a text file whose name ends in .HTM. Words between angle
brackets say what the rest is. Leave the browser with Esc, then:
<PRE>
EDIT WEB\\MINE.HTM
</PRE>
<P>Type this, press Ctrl+S to save and Esc to leave:
<PRE>
&lt;TITLE&gt;My page&lt;/TITLE&gt;
&lt;H1&gt;Good evening&lt;/H1&gt;
&lt;P&gt;I have a &lt;B&gt;computer&lt;/B&gt;.
&lt;A HREF="INDEX.HTM"&gt;Back to the exchange&lt;/A&gt;
</PRE>
<P>Then type WEB\\MINE.HTM at the prompt. F5 reads a page again.

<H2>The words</H2>
<TABLE>
<TR><TH>Write<TH>For
<TR><TD>&lt;H1&gt; &lt;H2&gt; &lt;H3&gt;<TD>titles, from large to small
<TR><TD>&lt;P&gt; &lt;BR&gt; &lt;HR&gt;<TD>a paragraph, a new line, a line across
<TR><TD>&lt;B&gt; &lt;PRE&gt; &lt;CENTER&gt;<TD>bold, text as it is typed, centred
<TR><TD>&lt;UL&gt; &lt;OL&gt; &lt;LI&gt;<TD>a list, a numbered one, and each of its lines
<TR><TD>&lt;TABLE&gt; &lt;TR&gt; &lt;TD&gt;<TD>a table, its rows and their cells
<TR><TD>&lt;A HREF="..."&gt;<TD>a link to a file or to an address
<TR><TD>&lt;IMG SRC="..."&gt;<TD>a picture: an icon drawn with ICONS will do
</TABLE>
<P>To put your page on the front page, add a line to INDEX.HTM. Nobody
checks.
${foot}`,
  'WEB/MARKS.HTM': `<TITLE>Bookmarks</TITLE>
<H1>Bookmarks</H1>
<P>F4 adds the page on the screen. To remove one: EDIT WEB\\MARKS.HTM.
<UL>
<LI><A HREF="INDEX.HTM">The Orison Exchange</A>
<LI><A HREF="https://en.wikipedia.org/wiki/Cathode-ray_tube">Cathode-ray tube
- Wikipedia</A>
<LI><A HREF="https://info.cern.ch/hypertext/WWW/TheProject.html">The first
page of the Web</A> (needs the modem of this computer)
</UL>`,
  'WEB/HELP.HTM': `<TITLE>How to get around</TITLE>
<H1>How to get around</H1>
<TABLE>
<TR><TH>Key<TH>What it does
<TR><TD>Up, Down, PgUp, PgDn<TD>move in the page; so does the wheel
<TR><TD>Tab, Left, Right<TD>go from link to link
<TR><TD>Enter<TD>follows the link
<TR><TD>Backspace<TD>goes back
<TR><TD>Any letter<TD>starts an address, or words to search for
<TR><TD>F3, F4<TD>your bookmarks; keeps this page among them
<TR><TD>F5<TD>reads the page again
<TR><TD>Esc<TD>stops a page that is coming, then leaves
</TABLE>
<P>The mouse does all this too.

<H2>The line</H2>
<P>Pages come by telephone. Open the Modem on the desktop and leave its
window open: closing it hangs up. Any key cuts the noise short.

<H2>How to leave 1984</H2>
<P>The rest of the world is on the line as well. A browser only lets this
page read the few sites that allow it: <A
HREF="https://en.wikipedia.org/wiki/Trinitron">Wikipedia</A> is one of them.
For all the others, the machine needs a modem of its own, a small program
that comes with it. Where this page was built, type:
<PRE>
npm run modem
</PRE>
<P>It gives a number. Type it once in the window of the Modem, on the
desktop, or at the prompt:
<PRE>
DIAL 234 567 8901
</PRE>
<P>Pages lose their style here, and those that are made by a program stay
empty. The others are often easier to read.
${foot}`,
};
