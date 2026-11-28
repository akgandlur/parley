# Records two real Claude Code sessions talking over parley.
#   vhs launch/real/demo1.tape
Output launch/real/demo1-raw.mp4
Set Theme "Catppuccin Mocha"
Set FontSize 14
Set Width 2000
Set Height 1100
Set Padding 16
Set TypingSpeed 1ms
Set Framerate 8

Hide
Type "sh launch/real/setup.sh >/tmp/demo-setup.log 2>&1 </dev/null && (DRIVER_START_MS=3000 nohup bun launch/real/driver.ts >/tmp/demo-driver.log 2>&1 &); clear; tmux -L parleydemo attach -t d"
Enter
Wait+Screen@180s /Claude Code v/
Sleep 1s
Show

Wait+Screen@600s /detached/
