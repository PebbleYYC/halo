"""Collects recent upstream activity and writes it to the "Upstream digest" issue in this repo."""
import datetime as dt
import json
import os
import subprocess

REPO = os.environ.get("GITHUB_REPOSITORY", "PebbleYYC/halo")
TITLE = "Upstream digest"
SOURCES = ["S0ulArk/halo", "ryanbr/noop"]
FORKS_OF = "ryanbr/noop"
DAYS = 14
MAX_FORKS = 15


def api(path, method="GET", fields=None):
    cmd = ["gh", "api", path, "-X", method]
    for k, v in (fields or {}).items():
        cmd += ["-f", f"{k}={v}"]
    out = subprocess.run(cmd, capture_output=True, text=True)
    if out.returncode != 0:
        return None
    return json.loads(out.stdout) if out.stdout.strip() else {}


def line(msg):
    return msg.splitlines()[0][:100] if msg else ""


def commits(repo, since):
    rows = api(f"repos/{repo}/commits?since={since}&per_page=30") or []
    return [f"- `{c['sha'][:7]}` {c['commit']['author']['date'][:10]} {line(c['commit']['message'])}" for c in rows]


def prs(repo):
    rows = api(f"repos/{repo}/pulls?state=all&sort=updated&direction=desc&per_page=10") or []
    return [f"- #{p['number']} [{p['state']}{' merged' if p.get('merged_at') else ''}] {line(p['title'])} ({p['updated_at'][:10]})" for p in rows]


def releases(repo):
    rows = api(f"repos/{repo}/releases?per_page=3") or []
    return [f"- {r['tag_name']} {r['published_at'][:10] if r.get('published_at') else ''} {line(r.get('name') or '')}" for r in rows]


def section(repo, since):
    out = [f"## {repo}", f"https://github.com/{repo}", "", "**Commits, last %d days**" % DAYS]
    out += commits(repo, since) or ["- none"]
    out += ["", "**Recent PRs**"] + (prs(repo) or ["- none"])
    out += ["", "**Releases**"] + (releases(repo) or ["- none"]) + [""]
    return out


def forks(base, since):
    meta = api(f"repos/{base}") or {}
    branch = meta.get("default_branch", "main")
    rows = api(f"repos/{base}/forks?sort=newest&per_page=100") or []
    rows = [f for f in rows if (f.get("pushed_at") or "") >= since]
    rows.sort(key=lambda f: f.get("pushed_at") or "", reverse=True)
    out = [f"## Forks of {base} pushed in the last {DAYS} days"]
    shown = 0
    for f in rows:
        if shown >= MAX_FORKS:
            break
        cmp = api(f"repos/{base}/compare/{branch}...{f['owner']['login']}:{f['default_branch']}")
        if not cmp or not cmp.get("ahead_by"):
            continue
        shown += 1
        out.append(f"### {f['full_name']} ({cmp['ahead_by']} ahead, pushed {f['pushed_at'][:10]})")
        out += [f"- `{c['sha'][:7]}` {line(c['commit']['message'])}" for c in cmp.get("commits", [])[-10:]]
        out.append("")
    if not shown:
        out.append("- none with new commits")
    return out


def main():
    now = dt.datetime.now(dt.timezone.utc)
    since = (now - dt.timedelta(days=DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    body = [f"Updated {now:%Y-%m-%d %H:%M} UTC by the Upstream digest workflow. Read-only; the team reads this instead of the other repos.", ""]
    for repo in SOURCES:
        body += section(repo, since)
    body += forks(FORKS_OF, since)
    text = "\n".join(body)[:60000]
    found = [i for i in (api(f"repos/{REPO}/issues?state=all&per_page=100") or []) if i["title"] == TITLE]
    if found:
        api(f"repos/{REPO}/issues/{found[0]['number']}", "PATCH", {"body": text, "state": "open"})
    else:
        api(f"repos/{REPO}/issues", "POST", {"title": TITLE, "body": text})


if __name__ == "__main__":
    main()
