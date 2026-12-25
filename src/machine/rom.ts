/* ── disk: built-in files plus whatever the person saves (kept in this browser) ── */
import { PAGES } from './pages.ts';

export const ROM: Record<string, string> = {
  ...PAGES,
  'README.TXT': `ORISON-16 PERSONAL COMPUTER

This machine is imaginary, but most of it works. Files you
save stay on disk A in this browser.

Start here:
  DESK      a desktop with windows. Use the mouse on the glass.
  BASIC     a real BASIC. Try  RUN BASIC\\FERN
  VIEW      put your own picture or video on the tube
  CHAT      talk to an AI model
  DEMO      sit back

HELP lists everything. HELP and a word explains one command.
Tab completes names. Ctrl+C stops whatever is running.

The commands are files in A:\\DOS. DIR | MORE stops at each
screenful, DIR > LIST.TXT writes to a file, and *.TXT stands
for every text file.

AUTOEXEC.BAT runs at every start: EDIT AUTOEXEC.BAT changes it.`,
  'LETTER.DOC': `.RI 12 March 1984

.H1 .CE To whoever turns this on

Dear reader,

You are holding a letter written with *WRITER*, the word processor of the ORISON-16. Lines wrap by themselves: type on, and press Enter only at the end of a paragraph.

.H2 What it does

.LI *Bold* and _underlined_ words, with Ctrl+B and Ctrl+U
.LI Titles, headings and lists, with F5, F6 and F8
.LI Pages, counted at the foot of the screen
.LI A file that Word opens, from the File menu

F10 opens the menus and F1 lists the keys. Change this letter as you like: it is a file like the others, and TYPE LETTER.DOC shows what is inside.

.RI Yours,
.RI _The people of Orison Data Machines_
`,
  'AUTOEXEC.BAT': `@ECHO OFF
REM This file runs at every start.
PATH A:\\DOS
PROMPT $P$G
ECHO DESK opens the desktop. HELP lists everything.
ECHO.`,
  'CONFIG.SYS': `FILES=20
BUFFERS=15
DEVICE=A:\\DOS\\ANSI.SYS
DEVICE=A:\\DOS\\MOUSE.SYS
DEVICE=A:\\DOS\\SOUND.SYS`,
  'PHOSPHOR.TXT': `COMMON PHOSPHORS

P1   green            oscilloscopes, early terminals
P3   amber            office terminals
P4   white            black and white television
P7   blue, yellow     radar: a quick flash, long trail
P11  deep blue        photographing fast traces
P22  red, green, blue colour tubes
P31  blue-green       laboratory oscilloscopes
P39  green, long      slow-refresh terminals

Colour phosphors go dark within a millisecond or so.
The picture lasts only in your eye.`,
  'SERVICE.TXT': `SERVICE NOTES

One bright horizontal line . vertical deflection dead
Picture rolls .............. vertical hold
Picture tears sideways ..... horizontal hold
Colour fringes ............. convergence
Blotches of colour ......... purity: degauss it
Picture swells when bright . high-voltage supply
Diagonal white lines ....... blanking, or G2 too high
Ticking and flashes ........ high-voltage leak
Cuts out when tapped ....... cracked solder joint

A real tube holds a dangerous charge when unplugged.`,
  'BASIC/SINE.BAS': `10 REM TWO WAVES
20 CLS
30 FOR X=0 TO 319
40 PLOT X,100+70*SIN(X/25),10
50 PLOT X,100+70*COS(X/25),14
60 IF X MOD 4=0 THEN PAUSE 10
70 NEXT X`,
  'BASIC/MAZE.BAS': `10 REM THE ONE-LINE MAZE. CTRL+C STOPS IT
20 COLOR 11
30 PRINT CHR$(9585+INT(RND(1)*2));
40 GOTO 30`,
  'BASIC/FERN.BAS': `10 REM BARNSLEY FERN
20 CLS:X=0:Y=0
30 FOR I=1 TO 26000
40 R=RND(1)
50 IF R<.01 THEN A=0:B=.16*Y:GOTO 90
60 IF R<.86 THEN A=.85*X+.04*Y:B=.85*Y-.04*X+1.6:GOTO 90
70 IF R<.93 THEN A=.2*X-.26*Y:B=.23*X+.22*Y+1.6:GOTO 90
80 A=.28*Y-.15*X:B=.26*X+.24*Y+.44
90 X=A:Y=B
100 PLOT 160+X*24,196-Y*19,10
110 NEXT I`,
  'BASIC/SPIRO.BAS': `10 REM SPIROGRAPHS
20 CLS:R=60+RND(1)*30:S=8+INT(RND(1)*40):D=10+RND(1)*50
30 K=9+INT(RND(1)*7)
40 FOR T=0 TO 6.2832*20 STEP .06
50 X=160+(R-S)*COS(T)+D*COS((R-S)/S*T)
60 Y=100+((R-S)*SIN(T)-D*SIN((R-S)/S*T))*.85
70 IF T>0 THEN LINE U,V,X,Y,K
80 U=X:V=Y
90 NEXT T
100 PAUSE 1200:GOTO 20`,
  'BASIC/GUESS.BAS': `10 PRINT "I AM THINKING OF A NUMBER FROM 1 TO 100."
20 N=1+INT(RND(1)*100):C=0
30 INPUT "YOUR GUESS";G
40 C=C+1
50 IF G<N THEN PRINT "TOO LOW":SOUND 220,80:GOTO 30
60 IF G>N THEN PRINT "TOO HIGH":SOUND 330,80:GOTO 30
70 PRINT "YES! THAT TOOK ";C;" GUESSES."
80 PLAY "t180 l16 o5 c e g > c8"
90 INPUT "AGAIN (Y/N)";A$
100 IF UPPER$(LEFT$(A$,1))="Y" THEN GOTO 20`,
  'BASIC/SKETCH.BAS': `10 REM DRAW WITH THE MOUSE. KEYS 1-9 PICK A COLOUR
20 CLS:K=14:PRINT "DRAW ON THE GLASS. C CLEARS, Q QUITS"
30 A$=UPPER$(INKEY$)
40 IF A$="Q" THEN END
50 IF A$="C" THEN CLS
60 IF VAL(A$)>0 THEN K=VAL(A$)+6
70 X=MOUSEX:Y=MOUSEY
80 IF MOUSEB AND P THEN LINE U,V,X,Y,K
90 P=MOUSEB:U=X:V=Y
100 PAUSE 8:GOTO 30`,
  'BASIC/TUBE.BAS': `10 REM BASIC CAN DRIVE THE MONITOR ITSELF
20 H=GET("hsize"):R=GET("rot"):V=GET("curveX")
30 PRINT "HOLD ON..."
40 FOR T=0 TO 18.85 STEP .05
50 SET "hsize",H-.12*ABS(SIN(T))
60 SET "rot",R+4*SIN(T*2)
70 SET "curveX",V+.15*SIN(T)
80 PAUSE 16:NEXT T
90 SET "hsize",H:SET "rot",R:SET "curveX",V
100 DEGAUSS:PRINT "ALL PUT BACK."`,
  'MUSIC/NIGHT.MUS': `; Night bus. Channels A to D. HELP PLAY explains the notation.
A: t126 l16 @12 v6 [o4a>ceaec<a>c<a>ceaec<a>c o4fa>cfc<afafa>cfc<afa o4g>cegec<g>c<g>cegec<g>c o4gb>dgd<bgbgb>dgd<bgb]4
B: @50 v9 l8 r1r1r1r1 o5e4.dc4def4.ec2g4.fe4c4d2.r4 e4.dc4dea2.gfe4g4e4dc<b2.>r4 r1r1r1r1
C: @tri v13 l8 [o2[aa>a<a]2[ff>f<f]2 o3[cc>c<c]2 o2[gg>g<g]2]4
D: v9 l8 r1r1r1r1 [khshkksh]11 kshskkss`,
  'MUSIC/ARCADE.MUS': `; Coin-op. A fast loop.
A: t168 l8 @25 v9 [o5cre<b>rcrgfre<b>rcr<ar>cr<a>rer4 drf<a>rdra o5gfedc<bab]2
B: t168 l8 @12 v6 [o4eg>c<gegeg eg>c<gegeg eacaeaea fa>d<afafa gb>d<bgbgb]2
C: @tri v13 l8 [o3c<c>c<c>c<c>c<c> c<c>c<c>c<c>c<c< a>a<a>a<a>a<a>a< d>d<d>d<d>d<d>d< g>g<g>g<g>g<g>g]2
D: v9 l8 [khshkhshkhshkhshkhshkhshkhshkhshkhshksss]2`,
};
/* Bach, Prelude in C (BWV 846, 1722): each bar is five notes in one figure */
{
  const N = ['c', 'c+', 'd', 'd+', 'e', 'f', 'f+', 'g', 'g+', 'a', 'a+', 'b'],
    B =
      '48 52 55 60 64,48 50 57 62 65,47 50 55 62 65,48 52 55 60 64,48 52 57 64 69,48 50 54 57 62,47 50 55 62 67,47 48 52 55 60,45 48 52 55 60,38 45 50 54 60,43 47 50 55 59,43 46 52 55 61,41 45 50 57 62,41 44 50 53 59,40 43 48 55 60,40 41 45 48 53,38 41 45 48 53,31 38 43 47 53,36 40 43 48 52'
        .split(',')
        .map((b) => b.split(' ').map(Number)),
    q = (n: number) => `o${((n / 12) | 0) - 1}${N[n % 12]}`;
  ROM['MUSIC/PRELUDE.MUS'] =
    '; J. S. Bach, Prelude in C, BWV 846\nA: t68 l16 @25 v8 ' +
    B.map((b) => {
      const f = 'r8' + [2, 3, 4, 2, 3, 4].map((i) => q(b[i] + 12)).join('');
      return f + f;
    }).join('\n A: ') +
    ' o5c1\nB: @tri v11 l16 ' +
    B.map((b) => {
      const f = q(b[0] + 12) + '8.' + 'r16' + 'r4';
      return f + f;
    }).join('') +
    ' o3c1\nC: @tri v8 l16 ' +
    B.map((b) => {
      const f = 'r16' + q(b[1] + 12) + '8.r4';
      return f + f;
    }).join('') +
    ' o4e1';
}
