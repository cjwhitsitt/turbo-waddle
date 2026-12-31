# Security

## Report a vulnerability

Please report it privately. Don't open a public issue or pull request.

1. On GitHub, open the **Security** tab of this repository.
2. Choose **Report a vulnerability** and fill in the form. Only the maintainers can see the report.

This uses GitHub's private vulnerability reporting, which a repository owner must turn on in the
repository's security settings. If you don't see **Report a vulnerability**, it is still off. In that
case open an issue that asks for a private way to report, and leave out every detail of the
vulnerability.

Include the browser and its version, the steps to reproduce the problem, and what an attacker could
do with it. If a file triggers it, attach the smallest one that does. Don't send screenshots that you
aren't allowed to share.

Only the latest version on the default branch gets fixes.

## What counts

The page promises that files stay on the device and that a hostile file can do no harm. Reports about
these are especially useful:

- A way to make the page or its worker send data anywhere, or load code from another site
- A file or file name that runs a script or adds HTML to the page or to a Markdown report
- A file that crashes or hangs the page, or makes it use a great amount of memory
- Files, names or results that remain in the browser after the tab is closed
- An absolute path in a report

The [README](README.md#content-security-policy) describes a known gap: on hosts that can't send
headers, the browser does not enforce the content security policy inside the worker. A way to exploit
that gap is a vulnerability.

A wrong or outdated App Store rule is not a security problem. Open a normal issue for it.
