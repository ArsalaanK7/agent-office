// Runs one program in a terminal of its own, for server/terminal.js: Node cannot make one.
//   pty <columns> <rows> <program> [arguments]
// Its input and output pass through 0 and 1. On 3 come lines "<columns> <rows>" when the window changes.
// When 0 or 3 closes, also because the server crashed, the program is hung up on and does not live on.
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ioctl.h>
#include <sys/select.h>
#include <sys/wait.h>
#include <unistd.h>
#include <util.h>

static int again(void) { return errno == EAGAIN || errno == EINTR; }

int main(int argc, char **argv) {
  if (argc < 4) return 2;
  struct winsize size = { .ws_col = atoi(argv[1]), .ws_row = atoi(argv[2]) };
  int tty;
  pid_t child = forkpty(&tty, NULL, NULL, &size);
  if (child < 0) return 1;
  if (!child) {
    close(3);
    execvp(argv[3], argv + 3);
    dprintf(2, "%s could not start: %s\r\n", argv[3], strerror(errno));
    _exit(127);
  }
  signal(SIGPIPE, SIG_IGN);
  fcntl(tty, F_SETFL, O_NONBLOCK);

  static char in[65536], out[65536];
  char line[64];
  ssize_t have = 0, sent = 0, n;
  size_t len = 0;
  int over = 0;
  while (!over) {
    fd_set r, w;
    FD_ZERO(&r); FD_ZERO(&w);
    FD_SET(tty, &r); FD_SET(3, &r);
    // Output keeps flowing while input waits, or a program busy writing would never get to read.
    if (sent < have) FD_SET(tty, &w); else FD_SET(0, &r);
    if (select(tty + 1, &r, &w, NULL, NULL) < 0) { if (errno == EINTR) continue; break; }
    if (FD_ISSET(3, &r)) {
      n = read(3, line + len, sizeof line - 1 - len);
      if (n <= 0) break;
      line[len += n] = 0;
      for (char *end; (end = strchr(line, '\n')); len = strlen(line)) {
        if (sscanf(line, "%hu %hu", &size.ws_col, &size.ws_row) == 2) ioctl(tty, TIOCSWINSZ, &size);
        memmove(line, end + 1, strlen(end + 1) + 1);
      }
      if (len == sizeof line - 1) len = 0;
    }
    if (FD_ISSET(0, &r)) {
      if ((have = read(0, in, sizeof in)) <= 0) break;
      sent = 0;
    }
    if (FD_ISSET(tty, &w)) {
      n = write(tty, in + sent, have - sent);
      if (n > 0) sent += n;
      else if (n < 0 && !again()) over = 1;
      else usleep(10000);
    }
    if (FD_ISSET(tty, &r)) {
      n = read(tty, out, sizeof out);
      if (!n || (n < 0 && !again())) over = 1;
      for (ssize_t at = 0, m; at < n; at += m) if ((m = write(1, out + at, n - at)) < 0) { if (errno == EINTR) m = 0; else goto hangup; }
    }
  }
hangup:;
  // Like closing a terminal window. Whatever does not listen within a second is killed.
  int status = 0;
  pid_t done = 0, front = tcgetpgrp(tty);
  for (int i = 0; over && !done && i < 10; i++) if (!(done = waitpid(child, &status, WNOHANG))) usleep(20000);
  if (!done) kill(-child, SIGHUP);
  if (front > 0 && front != child) kill(-front, SIGHUP);
  close(tty);
  for (int i = 0; i < 50; i++) {
    if (!done) done = waitpid(child, &status, WNOHANG);
    if (done && (front <= 0 || kill(-front, 0) < 0)) break;
    usleep(20000);
  }
  if (!done) { kill(-child, SIGKILL); waitpid(child, &status, 0); }
  if (front > 0 && front != child) kill(-front, SIGKILL);
  return WIFEXITED(status) ? WEXITSTATUS(status) : 1;
}
