"""Drives Kano's game from a web page.

The original ran a blocking prompt that started real programs and talked to its window over a socket.
A page cannot block, so everything the game does to the outside world becomes an event in one ordered list.
The page plays those events in order, then calls back. The game's own code is not modified.

Each public function returns a JSON list of events:
  print    text for the terminal
  message  what the original sent to its window: a new step, a hint, the colour theme, or the end
  sound    {name, wait}      anim  {frames, across, speed}
  shell    {line, cwd}       nano  {file, cwd}      password {prompt}
"""
import contextlib
import getpass
import gettext
import io
import json
import os
import subprocess
import sys
import threading
import types

events = []


def emit(kind, **data):
    events.append(dict(data, kind=kind))


def flush():
    out = json.dumps(events)
    events.clear()
    return out


class Out(io.TextIOBase):
    def write(self, text):
        if text:
            if events and events[-1]["kind"] == "print":
                events[-1]["text"] += text
            else:
                emit("print", text=text)
        return len(text)

    def isatty(self):
        return True


# ---- Modules the browser's Python does not have

line_state = {"buffer": "", "begin": 0, "end": 0, "delims": " \t\n`~!@#$%^&*()-=+[{]}\\|;:'\",<>/?"}


def _stub(name, **attrs):
    module = types.ModuleType(name)
    module.__dict__.update(attrs)
    sys.modules[name] = module


def _user(_):
    return types.SimpleNamespace(pw_name=os.environ.get("LOGNAME"), pw_dir=os.path.expanduser("~"), pw_uid=0, pw_gid=0)


_stub("readline", get_line_buffer=lambda: line_state["buffer"], get_begidx=lambda: line_state["begin"],
      get_endidx=lambda: line_state["end"], get_completer_delims=lambda: line_state["delims"],
      set_completer_delims=lambda d: line_state.update(delims=d))
_stub("pwd", getpwnam=_user, getpwuid=_user)
_stub("grp", getgrgid=_user)
_stub("curses")
os.geteuid = os.getegid = lambda: 0


class Popen:
    """Commands that return text run at once. Shell lines are handed to the page."""
    run = None  # set by the page: (args, cwd) -> [stdout, stderr]

    def __init__(self, args, cwd=None, shell=False, **_):
        self.result = (None, None)
        if shell:
            emit("shell", line=args, cwd=cwd)
        elif args[0] == "sh":
            emit("shell", line="sh " + " ".join(args[1:]), cwd=cwd)
        else:
            self.result = tuple(Popen.run(json.dumps([a for a in args if a != ""]), cwd))

    def communicate(self):
        return self.result


class NoThread:
    """The original used threads to read nano's messages and to delay one colour change."""
    def __init__(self, target=None, args=(), **_):
        self.target, self.args, self.daemon = target, args, True

    def start(self):
        if "dark" in getattr(self.target, "__name__", ""):
            self.target(*self.args)


class Game:
    def __init__(self):
        self.step = self.controller = self.challenge = self.line = self.on_password = None

    # ---- Setup

    def load(self, username):
        """Import the game. The story reads the player's name while importing, so it must be known first."""
        os.environ["LOGNAME"] = os.environ["USER"] = username
        gettext.install("terminal-quest")
        sys.stdout = Out()
        threading.Thread = NoThread
        subprocess.Popen = Popen

        import linux_story.Animation as animation
        import linux_story.ChallengeController as controller
        import linux_story.sound_manager as sounds
        import linux_story.story.StepNano as step_nano
        import linux_story.story.terminals.terminal_nano as terminal_nano
        import linux_story.story.terminals.terminal_sudo as terminal_sudo
        from linux_story.MessageClient import MessageClient

        game = self

        class Client(MessageClient):
            def finish_if_server_ready(self, condition):
                return condition
        Client._MessageClient__send_message = lambda _, data: emit("message", **data)

        sounds.play_sound_toolset = lambda path, background=True: emit(
            "sound", name=os.path.splitext(os.path.basename(path))[0], wait=not background)

        def play(kind):
            def run(self, cycles=1, start_direction="left-to-right", speed=0):
                emit("anim", frames=self.load_animation(), across=kind, cycles=cycles,
                     speed=speed or 10, direction=start_direction)
            return run
        animation.Animation.play_finite = play(False)
        animation.Animation.play_across_screen = play(True)

        def nano(real_path, line):
            from linux_story.commands_real import sounds_manager
            sounds_manager.on_command_run(["nano"] + line.split())
            emit("nano", file=line.replace("~", fake_home()), cwd=real_path)
        terminal_nano.nano = nano
        step_nano.time = types.SimpleNamespace(sleep=self._nano_pause)

        def sudo(self, real_path, line, success, count=0, *args):
            hint = self._client.send_hint
            if count == 0:
                hint("\n{{gb:Type a password. You won't be able to see what you type.}}")
            elif count == 3:
                self.passed = False
                print("sudo: 3 incorrect password attempts")
                return

            def check(password):
                if password == "kano":
                    self.passed = True
                    success(*args)
                    return
                print("Sorry, try again.")
                if password == "" and count + 1 < 3:
                    hint("\n{{rb:You didn't type anything! You need to type a password!}}")
                sudo(self, real_path, line, success, count + 1, *args)
            game.on_password = check
            emit("password", prompt="[sudo] password for {}:".format(getpass.getuser()))
        terminal_sudo.TerminalSudo._TerminalSudo__sudo = sudo

        self.step_nano = step_nano
        self.controller = controller.ChallengeController(Client())
        self.client = self.controller._ChallengeController__message_client
        return flush()

    # ---- Playing

    def start(self, challenge, step):
        from linux_story.common import tq_file_system
        from linux_story.file_creation.FileTree import FileTree
        from linux_story.story.trees.default_trees import tree
        FileTree(tree, tq_file_system).parse_complete(challenge, step)
        self._enter(challenge, step)
        return flush()

    def _enter(self, challenge, step):
        from linux_story.launch_functions import get_step_class
        self.step = get_step_class(challenge, step)(self.client)
        self.at = (challenge, step)
        c = self.controller
        c._ChallengeController__send_start_challenge_data(self.step, self.step.TerminalClass.terminal_commands, challenge)
        if self.challenge is not None:
            c._ChallengeController__save_challenge(challenge, self.challenge)
        self.challenge = challenge
        self.step._run_after_text()

    @property
    def terminal(self):
        return self.step._terminal

    def prompt(self):
        return self.terminal.prompt.replace("\001", "").replace("\002", "")

    def run(self, line):
        """Start one line. The page then plays the events, and calls finish()."""
        t = self.terminal
        self.line = t.precmd(line)
        self.stop = t.onecmd(self.line)
        return flush()

    def password(self, text):
        self.on_password(text)
        return flush()

    def finish(self):
        """Check the line that has just run, and move on to the next step if it was right."""
        if self.terminal.postcmd(self.stop, self.line):
            challenge, step = self.step.next()
            if self.step.is_finished_game():
                emit("end")
            else:
                self._enter(challenge, step)
        return flush()

    # ---- Nano reports what is on its screen; Kano's own reader turns that into hints

    def nano(self, message):
        self.pauses = 0
        self.step_nano.open = lambda *_: io.StringIO(message)
        self.step_nano.os = types.SimpleNamespace(path=types.SimpleNamespace(exists=lambda *_: True))
        try:
            with contextlib.suppress(StopIteration, SyntaxError):
                self.step._nano.get_pipe_contents()
        finally:
            del self.step_nano.open
            self.step_nano.os = os
        return flush()

    def _nano_pause(self, _):
        self.pauses += 1
        if self.pauses > 1:
            raise StopIteration

    # ---- Tab

    def complete(self, line, cursor):
        delims = line_state["delims"]
        begin = cursor
        while begin and line[begin - 1] not in delims:
            begin -= 1
        line_state.update(buffer=line, begin=begin, end=cursor)
        found = []
        while (match := self.terminal.complete(line[begin:cursor], len(found))) is not None:
            found.append(match)
        events.clear()
        return json.dumps([begin, sorted(set(found))])


def fake_home():
    from linux_story.common import fake_home_dir
    return fake_home_dir


game = Game()
