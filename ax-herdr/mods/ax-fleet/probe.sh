# Machine health for the fleet panel, one "key=value" per line. POSIX sh,
# for Linux (Debian) and macOS. FLEET_FULL=1 adds the slower update count.
export LC_ALL=C
if [ -r /proc/loadavg ]; then
	echo "load=$(cut -d' ' -f1 /proc/loadavg)"
	echo "cpus=$(nproc)"
	echo "up=$(cut -d. -f1 /proc/uptime)"
else
	echo "load=$(sysctl -n vm.loadavg | awk '{print $2}')"
	echo "cpus=$(sysctl -n hw.ncpu)"
	echo "up=$(( $(date +%s) - $(sysctl -n kern.boottime | sed 's/^{ sec = \([0-9]*\),.*/\1/') ))"
fi
# The fullest local disk file system (ext4, Btrfs, ...); on macOS the data
# volume, not the many system and disk image volumes
if [ -d /System/Volumes/Data ]; then
	set -- /System/Volumes/Data
else
	set -- -l
fi
df -P "$@" 2>/dev/null | awk 'NR > 1 && $1 ~ /^\/dev\// && $6 !~ /^\/(boot|snap)/ {
	u = $5; sub("%", "", u)
	if (u + 0 >= m) { m = u + 0; p = $6 }
} END { if (p != "") print "disk=" m " " p }'
if command -v systemctl >/dev/null 2>&1; then
	echo "failed=$(systemctl --failed --no-legend --plain 2>/dev/null | wc -l | tr -d ' ')"
fi
[ -e /var/run/reboot-required ] && echo "reboot=1"
if [ "$FLEET_FULL" = 1 ]; then
	if command -v apt >/dev/null 2>&1 && [ -d /var/lib/apt ]; then
		echo "updates=$(apt list --upgradable 2>/dev/null | grep -c upgradable)"
	elif command -v brew >/dev/null 2>&1; then
		echo "updates=$(HOMEBREW_NO_AUTO_UPDATE=1 brew outdated -q 2>/dev/null | wc -l | tr -d ' ')"
	fi
fi
exit 0
