/* Emscripten has no user database. This supplies one user, so `ls -l` shows the player's name. */
#include <grp.h>
#include <pwd.h>
#include <stdlib.h>
#include <string.h>
static struct passwd pw; static struct group gr;
static char *who(void) { char *u = getenv("USER"); return u && *u ? u : "you"; }
struct passwd *getpwuid(uid_t uid) { pw.pw_name = who(); pw.pw_passwd = "x"; pw.pw_uid = uid; pw.pw_gid = 0; pw.pw_dir = "/home"; pw.pw_shell = "/bin/bash"; pw.pw_gecos = ""; return &pw; }
struct passwd *getpwnam(const char *n) { return strcmp(n, who()) ? NULL : getpwuid(0); }
struct group *getgrgid(gid_t gid) { gr.gr_name = who(); gr.gr_passwd = "x"; gr.gr_gid = gid; gr.gr_mem = NULL; return &gr; }
struct group *getgrnam(const char *n) { return strcmp(n, who()) ? NULL : getgrgid(0); }
