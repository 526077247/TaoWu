import type { ScrollView } from 'cc';

export enum SnapStatus {
    NoTargetSet = 0,
    TargetHasSet = 1,
    SnapMoving = 2,
    SnapMoveFinish = 3
}

// 列表和网格共用吸附状态。负数是有效索引，用 null 表示没有目标。
export class SnapMotion<T> {
    target: T | null = null;
    forced = false;
    finished = false;
    maxSpeed = -1;
    private speed = 0;
    private lastX = 0;
    private lastY = 0;
    private sampling = false;

    clear(): void {
        this.target = null;
        this.forced = this.finished = this.sampling = false;
        this.maxSpeed = -1;
        this.speed = 0;
    }

    // 仅采样惯性阶段。无限滚动会重定位 Content，等待其惯性结束后再吸附。
    ready(view: ScrollView, infinite: boolean, dt: number, threshold: number, immediate: boolean): boolean {
        if (!view.isAutoScrolling()) {
            this.sampling = false;
            return true;
        }
        const pos = view.content.position;
        const delta = Math.max(Math.abs(pos.x - this.lastX), Math.abs(pos.y - this.lastY));
        const slow = this.sampling && dt > 0 && delta < threshold * dt;
        this.lastX = pos.x;
        this.lastY = pos.y;
        this.sampling = true;
        if (!immediate && (infinite || !slow)) return false;
        view.stopAutoScroll();
        this.sampling = false;
        return true;
    }

    // 临界阻尼的解析解，逐帧保留速度。返回本帧移动量，不越过目标。
    step(distance: number, dt: number, smoothTime: number, threshold: number, immediate: boolean): number {
        const omega = 2 / Math.max(smoothTime, 0.0001);
        const decay = Math.exp(-omega * dt);
        const change = (omega * distance - this.speed) * dt;
        const remaining = (distance + change) * decay;
        this.speed = Math.max(0, (this.speed + omega * change) * decay);
        let move = Math.max(0, distance - remaining);
        if (this.maxSpeed > 0) {
            move = Math.min(move, this.maxSpeed * dt);
            this.speed = Math.min(this.speed, this.maxSpeed);
        }
        this.finished = immediate || distance - move <= Math.max(threshold, 0.001);
        return this.finished ? distance : move;
    }
}

export enum ItemCornerEnum {
    LeftBottom = 0,
    LeftTop = 1,
    RightTop = 2,
    RightBottom = 3
}

export enum ListItemArrangeType {
    TopToBottom = 0,
    BottomToTop = 1,
    LeftToRight = 2,
    RightToLeft = 3
}

export enum GridItemArrangeType {
    TopLeftToBottomRight = 0,
    BottomLeftToTopRight = 1,
    TopRightToBottomLeft = 2,
    BottomRightToTopLeft = 3
}

export enum GridFixedType {
    ColumnCountFixed = 0,
    RowCountFixed = 1
}

export class RowColumnPair {
    constructor(
        public mRow: number = 0,
        public mColumn: number = 0,
    ) {}

    equals(other: RowColumnPair): boolean {
        return this.mRow === other.mRow && this.mColumn === other.mColumn;
    }

    static equals(a: RowColumnPair, b: RowColumnPair): boolean {
        return a.mRow === b.mRow && a.mColumn === b.mColumn;
    }

    static notEquals(a: RowColumnPair, b: RowColumnPair): boolean {
        return a.mRow !== b.mRow || a.mColumn !== b.mColumn;
    }
}