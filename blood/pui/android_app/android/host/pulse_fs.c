// One file read for the UI.
//
// The app has to read the scored day that the Kotlin side wrote, and a Blood `@export` may only need extern services,
// so the read lives here and is declared in package.blood as the PulseFs service. Deliberately narrow: a path and a
// buffer, no listing, no writing, no environment.
#include <errno.h>
#include <fcntl.h>
#include <stddef.h>
#include <unistd.h>

#define PULSE_PATH_MAX 512

long pulse_read_file(const unsigned char *path, size_t path_len, unsigned char *out, size_t cap) {
  if (path == NULL || out == NULL || path_len == 0 || path_len >= PULSE_PATH_MAX) return -1;
  char name[PULSE_PATH_MAX];
  for (size_t i = 0; i < path_len; i++) name[i] = (char)path[i];
  name[path_len] = '\0';

  int fd = open(name, O_RDONLY | O_CLOEXEC);
  if (fd < 0) return -1;
  size_t total = 0;
  while (total < cap) {
    ssize_t n = read(fd, out + total, cap - total);
    if (n < 0) {
      if (errno == EINTR) continue;
      close(fd);
      return -1;
    }
    if (n == 0) break;
    total += (size_t)n;
  }
  close(fd);
  return (long)total;
}
