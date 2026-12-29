"""Runs inside the page's Python. Works out what a player could type to pass the current step."""
import json
import os


def look(game):
    step = game.step
    t = step._terminal
    nano = step.get_nano_logic()
    commands = step.commands
    if isinstance(commands, str):
        commands = [commands] if commands else []
    here, there = step.get_fake_path(), step.end_dir
    return json.dumps({
        "at": list(game.at), "commands": list(commands), "here": here, "end": there,
        "powers": list(t.terminal_commands),
        "nano": {"name": nano.get_goal_nano_save_name(), "text": nano.get_goal_nano_end_content()},
        "own_check": type(step).check_command.__qualname__ + "|" + type(step).block_command.__qualname__ + "|" + type(step).check_output.__qualname__,
    })
