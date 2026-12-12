"""用存档回执检查进服结果。仅依赖 Python 3 标准库，不访问服务器。"""
import json
import sys
from pathlib import Path

def check_smoke(job):
    if not isinstance(job, dict) or job.get("action") != "smoke_test":
        return False, "不是进服冒烟回执"
    if job.get("state") != "done":
        return False, "任务尚未正常完成"
    result = job.get("result")
    if not isinstance(result, dict):
        return False, "没有业务结果"
    stages = result.get("stages")
    if not isinstance(stages, list) or not all(isinstance(stage, str) for stage in stages):
        return False, "缺少可读的阶段记录"
    if result.get("success") is not True:
        return False, "未确认进服，最后记录为 " + (stages[-1] if stages else "空")
    if "enter_game" not in stages:
        return False, "成功标记缺少 enter_game 记录"
    return True, "确认角色已进服，具体玩法仍需单独验证"


def main(paths):
    default = not paths
    if default:
        paths = [Path(__file__).with_name(name) for name in ("selection.json", "entered.json")]
    decisions = []
    for path in paths:
        path = Path(path)
        try:
            job = json.loads(path.read_text(encoding="utf-8-sig"))
            ok, reason = check_smoke(job)
        except (OSError, ValueError) as exc:
            print(f"{path.name}  读取失败  {exc}", file=sys.stderr)
            return 2
        decisions.append(ok)
        print(f"{path.name}  {'通过' if ok else '未通过'}  {reason}")
    if default:
        return 0 if decisions == [False, True] else 1
    return 0 if all(decisions) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
