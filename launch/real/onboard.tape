# Records a first-time join of parley in a brand-new Claude Code.
#   vhs launch/real/onboard.tape
Output launch/real/onboard-raw.mp4
Set Theme "Catppuccin Mocha"
Set FontSize 15
Set Width 1400
Set Height 1100
Set Padding 16
Set TypingSpeed 1ms
Set Framerate 8

Hide
Type "sh launch/real/onboard-setup.sh >/tmp/demo-setup.log 2>&1 </dev/null && (DRIVER_START_MS=3000 nohup bun launch/real/onboard-driver.ts >/tmp/demo-driver.log 2>&1 &); clear; tmux -L parleydemo attach -t d"
Enter
Wait+Screen@180s /Claude Code v/
Sleep 1s
Show

Wait+Screen@1200s /detached/
