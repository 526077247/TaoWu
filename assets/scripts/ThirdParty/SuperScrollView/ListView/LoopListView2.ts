import { _decorator, Node, Vec3, Prefab, Enum, Vec2, ScrollView, Component, EventTouch, UITransform, math, Mask } from 'cc';
import { ClickEventListener } from '../Common/ClickEventListener';
import { ListItemArrangeType, SnapMotion } from '../Common/CommonDefine';
import { ItemPosMgr } from '../Common/ItemPosMgr';
import { ItemPool } from './LoopListItemPool';
import { LoopListViewItem2 } from './LoopListViewItem2';
const { ccclass, property } = _decorator;


@ccclass('ItemPrefabConfData')
export class ItemPrefabConfData {
    @property(Node)
    mItemPrefab: Node| Prefab = null;
    
    @property
    mPadding: number = 0;
    
    @property
    mInitCreateCount: number = 0;
    
    @property
    mStartPosOffset: number = 0;
}

/** 列表初始化参数 */
export class LoopListViewInitParam {
    // 所有默认值
    public distanceForRecycle0: number = 300; // mDistanceForRecycle0 应大于 mDistanceForNew0
    public distanceForNew0: number = 200;
    public distanceForRecycle1: number = 300; // mDistanceForRecycle1 应大于 mDistanceForNew1
    public distanceForNew1: number = 200;
    public smoothDumpRate: number = 0.3;
    public snapFinishThreshold: number = 0.01;
    public snapVecThreshold: number = 145;
    public itemDefaultWithPaddingSize: number = 20; // 带间距的项目默认大小

    /** 复制默认初始化参数 */
    public static copyDefaultInitParam(): LoopListViewInitParam {
        return new LoopListViewInitParam();
    }
}


@ccclass('LoopListView2')
export class LoopListView2 extends Component {
    @property([ItemPrefabConfData])
    mItemPrefabDataList: ItemPrefabConfData[] = [];
    @property({ type: Enum(ListItemArrangeType) })
    arrangeType: ListItemArrangeType = ListItemArrangeType.TopToBottom;
    @property
    mSupportScrollBar: boolean = true;
    @property
    mItemSnapEnable: boolean = false;
    @property
    viewPortSnapPivot: Vec2 = new Vec2(0.5, 0.5);
    @property
    itemSnapPivot: Vec2 = new Vec2(0.5, 0.5);
    @property
    mSnapMoveDefaultMaxAbsVec: number = 3400;

    // 私有变量
    private mItemPoolDict: Map<string, ItemPool> = new Map();
    private mItemPoolList: ItemPool[] = [];
    private mItemList: LoopListViewItem2[] = [];
    private mContainerTrans: UITransform = null;
    private mScrollRect: ScrollView = null;
    private viewPortRectTransform: UITransform = null;
    private itemDefaultWithPaddingSize: number = 20;
    private mItemTotalCount: number = 0;
    private savedScrollBar = true;
    private savedElastic = true;
    private mIsVertList: boolean = false;
    private onGetItemByIndex: (list: LoopListView2, index: number) => LoopListViewItem2 = null;
    private itemWorldCorners: Vec3[] = [new Vec3(), new Vec3(), new Vec3(), new Vec3()];
    private viewPortRectLocalCorners: Vec3[] = [new Vec3(), new Vec3(), new Vec3(), new Vec3()];
    private curReadyMinItemIndex: number = 0;
    private curReadyMaxItemIndex: number = 0;
    private needCheckNextMinItem: boolean = true;
    private needCheckNextMaxItem: boolean = true;
    private itemPosMgr: ItemPosMgr = null;
    private distanceForRecycle0: number = 300;
    private distanceForNew0: number = 200;
    private distanceForRecycle1: number = 300;
    private distanceForNew1: number = 200;
    private mIsDraging: boolean = false;
    private lastItemIndex: number = 0;
    private lastItemPadding: number = 0;
    private smoothDumpRate: number = 0.3;
    private snapFinishThreshold: number = 0.1;
    private snapVecThreshold: number = 145;
   
    private mCurSnapNearestItemIndex: number | null = null;
    private scrollBarClickEventListener: ClickEventListener = null;
    private readonly curSnapData = new SnapMotion<number>();
    private mListViewInited: boolean = false;
    private listUpdateCheckFrameCount: number = 0;
    /** 最近一次可见窗的首项索引：可见窗被清空后用它兜底重建，避免整窗退回第 0 项 */
    private mLastShownFirstIndex: number = 0;

    public onBeginDragAction: (event: EventTouch) => void = null;
    public onDragingAction: (event: EventTouch) => void = null;
    public onEndDragAction: (event: EventTouch) => void = null;
    public onSnapItemFinished: (list: LoopListView2, item: LoopListViewItem2) => void = null;
    public onSnapNearestChanged: (list: LoopListView2, item: LoopListViewItem2) => void = null;

    // 公共属性访问器
    get curSnapNearestItemIndex(): number { return this.mCurSnapNearestItemIndex ?? -1; }
    get itemPrefabDataList(): ItemPrefabConfData[] { return this.mItemPrefabDataList; }
    get itemList(): LoopListViewItem2[] { return this.mItemList; }
    get isVertList(): boolean { return this.mIsVertList; }
    get isInfinite(): boolean { return this.mItemTotalCount < 0; }

    private setCountAndScrollMode(count: number): void {
        if (this.isInfinite !== (count < 0)) {
            this.mScrollRect.stopAutoScroll();
            if (count < 0) {
                this.savedScrollBar = this.mSupportScrollBar;
                this.savedElastic = this.mScrollRect.elastic;
                this.mSupportScrollBar = false;
                this.mScrollRect.elastic = false;
            } else {
                this.mSupportScrollBar = this.savedScrollBar;
                this.mScrollRect.elastic = this.savedElastic;
            }
            this.curReadyMinItemIndex = this.curReadyMaxItemIndex = 0;
        }
        if (!count || count <= this.lastItemIndex) {
            this.lastItemIndex = 0;
            this.lastItemPadding = 0;
        }
        this.mCurSnapNearestItemIndex = null;
        this.mItemTotalCount = count;
        this.itemPosMgr.setItemMaxCount(this.mSupportScrollBar ? count : 0);
    }

    get itemTotalCount(): number { return this.mItemTotalCount; }
    get containerTrans(): UITransform { return this.mContainerTrans; }
    get scrollRect(): ScrollView { return this.mScrollRect; }
    get isDraging(): boolean { return this.mIsDraging; }
    get isListViewInited(): boolean { return this.mListViewInited; }
    get itemSnapEnable(): boolean { return this.mItemSnapEnable; }
    set itemSnapEnable(value: boolean) {
        this.mItemSnapEnable = value;
        this.clearSnapData();
    }
    get supportScrollBar(): boolean { return this.mSupportScrollBar; }
    set supportScrollBar(value: boolean) { this.mSupportScrollBar = value; }
    get snapMoveDefaultMaxAbsVec(): number { return this.mSnapMoveDefaultMaxAbsVec; }
    set snapMoveDefaultMaxAbsVec(value: number) { this.mSnapMoveDefaultMaxAbsVec = value; }

    protected onEnable(): void {
        this.node.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
    }

    protected onDisable(): void {
        this.node.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.off(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.off(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
        this.mIsDraging = false;
        this.clearSnapData();
    }

    private onTouchStart(event: EventTouch) {
        if (this.mIsDraging) return;
        
        this.mIsDraging = true;
        this.curSnapData.clear();
        if(this.onBeginDragAction != null)
        {
            this.onBeginDragAction(event);
        }
    }
    
    private onTouchMove(event: EventTouch) {

        if(this.onDragingAction != null)
        {
            this.onDragingAction(event);
        }
    }
    
    private onTouchEnd(event: EventTouch) {
        this.mIsDraging = false;
        if (this.onEndDragAction != null)
        {
            this.onEndDragAction(event);
        }
    }
    
    private onTouchCancel(event: EventTouch) {
        this.onTouchEnd(event);
    }
    
    // 获取预制体配置数据
    public getItemPrefabConfData(prefabName: string): ItemPrefabConfData {
        for (const data of this.mItemPrefabDataList) {
            if (!data.mItemPrefab) {
                console.error("A item prefab is null");
                continue;
            }
            const prefab = data.mItemPrefab instanceof Prefab ? data.mItemPrefab.data : data.mItemPrefab;
            if (prefabName === prefab.name) {
                return data;
            }
        }
        return null;
    }

    // 设置回收距离
    public setDistanceForRecycle(distanceForRecycle0: number, distanceForRecycle1: number): void {
        this.distanceForRecycle0 = distanceForRecycle0;
        this.distanceForRecycle1 = distanceForRecycle1;
    }

    // 设置新建距离
    public setDistanceForNew(distanceForNew0: number, distanceForNew1: number): void {
        this.distanceForNew0 = distanceForNew0;
        this.distanceForNew1 = distanceForNew1;
    }

    // 清理列表视图
    public clearListView(): void {
        this.setListItemCount(0, true);
        for (const pool of this.mItemPoolList) {
            pool.clearPool();
        }
        this.mItemPoolList = [];
        this.mItemPoolDict.clear();
        this.onGetItemByIndex = null;
        this.mListViewInited = false;
    }

    public cleanUp(name: string = null, beforeDestroy:(node: Node)=> void = null)
    {
        if (name == null)
        {
            let count = this.mItemPoolList.length;
            for (let i = 0; i < count; ++i)
            {
                this.mItemPoolList[i].cleanUp(beforeDestroy);
            }
        }
        else
        {
            const pool = this.mItemPoolDict.get(name);
            if(!!pool) pool.cleanUp(beforeDestroy);
        }
    }

    // 初始化列表视图
    public initListView(
        itemTotalCount: number,
        onGetItemByIndex: (list: LoopListView2, index: number) => LoopListViewItem2,
        initParam: LoopListViewInitParam = null
    ): void {
        if (initParam) {
            this.distanceForRecycle0 = initParam.distanceForRecycle0;
            this.distanceForNew0 = initParam.distanceForNew0;
            this.distanceForRecycle1 = initParam.distanceForRecycle1;
            this.distanceForNew1 = initParam.distanceForNew1;
            this.smoothDumpRate = initParam.smoothDumpRate;
            this.snapFinishThreshold = initParam.snapFinishThreshold;
            this.snapVecThreshold = initParam.snapVecThreshold;
            this.itemDefaultWithPaddingSize = initParam.itemDefaultWithPaddingSize;
        }

        this.mScrollRect = this.getComponent(ScrollView);
        if (!this.mScrollRect) {
            console.error("ListView Init Failed! ScrollRect component not found!");
            return;
        }

        if (this.distanceForRecycle0 <= this.distanceForNew0) {
            console.error("distanceForRecycle0 should be bigger than distanceForNew0");
        }
        if (this.distanceForRecycle1 <= this.distanceForNew1) {
            console.error("distanceForRecycle1 should be bigger than distanceForNew1");
        }

        this.curSnapData.clear();
        this.itemPosMgr = new ItemPosMgr(this.itemDefaultWithPaddingSize);
        this.mContainerTrans = this.mScrollRect.content.getComponent(UITransform);
        this.viewPortRectTransform = this.mScrollRect.getComponentInChildren(Mask)?.getComponent(UITransform);
        
        if (!this.viewPortRectTransform) {
            this.viewPortRectTransform = this.mScrollRect.node.getComponent(UITransform);
        }
        this.mIsVertList = (this.arrangeType === ListItemArrangeType.TopToBottom || 
                          this.arrangeType === ListItemArrangeType.BottomToTop);
        this.mScrollRect.horizontal = !this.mIsVertList;
        this.mScrollRect.vertical = this.mIsVertList;

        this.setScrollbarListener();
        this.adjustPivot(this.viewPortRectTransform);
        this.adjustPivot(this.mContainerTrans);

        this.clearListView();
        this.initItemPool();

        // 未测量项的默认行高必须取预制体实测值。
        const resolvedItemSize = this.resolveDefaultItemSize(initParam);
        if (resolvedItemSize > 0 && resolvedItemSize !== this.itemDefaultWithPaddingSize) {
            this.itemDefaultWithPaddingSize = resolvedItemSize;
            this.itemPosMgr = new ItemPosMgr(this.itemDefaultWithPaddingSize);
        }

        this.onGetItemByIndex = onGetItemByIndex;

        if (this.mListViewInited) {
            console.error("LoopListView2.InitListView method can be called only once.");
        }
        this.mListViewInited = true;
        this.resetListView();
        this.setCountAndScrollMode(itemTotalCount);

        this.curReadyMaxItemIndex = 0;
        this.curReadyMinItemIndex = 0;
        this.needCheckNextMaxItem = true;
        this.needCheckNextMinItem = true;
        this.updateContentSize();
    }

    /**
     * 取“尚未测量过的 item”的默认尺寸（item 尺寸 + padding）。
     * ItemPosMgr 用它估算全表总高：估小了会让 content 尺寸、滚动边界、item 绝对坐标一起失真
     * （数据量大时误差可达数十万像素），所以优先用预制体实测值，而不是写死的 20。
     */
    private resolveDefaultItemSize(initParam: LoopListViewInitParam): number {
        for (const data of this.mItemPrefabDataList) {
            if (!data || !data.mItemPrefab) continue;
            const template = data.mItemPrefab instanceof Prefab ? data.mItemPrefab.data : data.mItemPrefab;
            const rtf = template.getComponent(UITransform);
            if (!rtf) continue;
            const size = (this.mIsVertList ? rtf.height : rtf.width) + (data.mPadding || 0);
            if (size > 0) return size;
        }
        if (initParam && initParam.itemDefaultWithPaddingSize > 0) {
            return initParam.itemDefaultWithPaddingSize;
        }
        return this.itemDefaultWithPaddingSize > 0 ? this.itemDefaultWithPaddingSize : 20;
    }

    // 设置滚动条监听
    private setScrollbarListener(): void {
        this.scrollBarClickEventListener = null;
        let curScrollBar: Node = null;
        if (this.mIsVertList && this.mScrollRect.verticalScrollBar) {
            curScrollBar = this.mScrollRect.verticalScrollBar.node;
        } else if (!this.mIsVertList && this.mScrollRect.horizontalScrollBar) {
            curScrollBar = this.mScrollRect.horizontalScrollBar.node;
        }
        if (!curScrollBar) return;

        const listener:ClickEventListener = ClickEventListener.get(curScrollBar);
        this.scrollBarClickEventListener = listener;
        listener.setPointerUpHandler(this.onPointerUpInScrollBar.bind(this));
        listener.setPointerDownHandler(this.onPointerDownInScrollBar.bind(this));
    }

    private onPointerDownInScrollBar(): void {
        this.curSnapData.clear();
    }

    private onPointerUpInScrollBar(): void {
        this.clearSnapData();
    }

    // 重置列表视图
    public resetListView(resetPos: boolean = true): void {
        // 获取视口四个角的本地坐标
        const corners = [];        
        const width = this.viewPortRectTransform.width;
        const height = this.viewPortRectTransform.height;
        
        // 本地坐标（相对于节点中心）
        corners[0] = new Vec3(width * (-this.viewPortRectTransform.anchorX), height * (-this.viewPortRectTransform.anchorY), 0); // 左下
        corners[1] = new Vec3(width * (-this.viewPortRectTransform.anchorX), height * (1-this.viewPortRectTransform.anchorY), 0);  // 左上
        corners[2] = new Vec3(width * (1-this.viewPortRectTransform.anchorX), height * (1-this.viewPortRectTransform.anchorY), 0);   // 右上
        corners[3] = new Vec3(width * (1-this.viewPortRectTransform.anchorX), height * (-this.viewPortRectTransform.anchorY), 0);  // 右下

        for (let i = 0; i < 4; i++) {
            this.viewPortRectLocalCorners[i].set(corners[i]);
        }

        if (resetPos) {
            this.mContainerTrans.node.setPosition(0, 0, 0);
        }
        this.clearSnapData();
    }

    // 设置列表项数量
    public setListItemCount(itemCount: number, resetPos: boolean = true): void {
        if (itemCount === this.mItemTotalCount) {
            if (resetPos && itemCount !== 0)
            {
                this.movePanelToItemIndex(0, 0);
                return;
            }
            return;
        }

        this.curSnapData.clear();
        const modeChanged = this.isInfinite !== (itemCount < 0);
        this.setCountAndScrollMode(itemCount);

        if (this.mItemTotalCount === 0) {
            this.mScrollRect.stopAutoScroll();
            this.curReadyMaxItemIndex = 0;
            this.curReadyMinItemIndex = 0;
            this.needCheckNextMaxItem = false;
            this.needCheckNextMinItem = false;
            this.recycleAllItem();
            this.clearAllTmpRecycledItem();
            this.updateContentSize();
            return;
        }

        if (!this.isInfinite && this.curReadyMaxItemIndex >= this.mItemTotalCount) {
            this.curReadyMaxItemIndex = this.mItemTotalCount - 1;
        }

        this.needCheckNextMaxItem = true;
        this.needCheckNextMinItem = true;

        if (modeChanged && !resetPos && this.mItemList.length) {
            // 切换坐标系时按视口内首个起点定位，避免沿用旧 Content 的绝对坐标。
            const axis = this.mIsVertList ? 'y' : 'x';
            const sign = this.arrangeType === ListItemArrangeType.TopToBottom ||
                this.arrangeType === ListItemArrangeType.RightToLeft ? -1 : 1;
            const origin = this.mContainerTrans.node.position[axis];
            for (const item of this.mItemList) {
                const offset = sign * (item.node.position[axis] + origin);
                if (offset < 0) continue;
                const index = item.itemIndex;
                this.movePanelToItemIndex(this.isInfinite ? index : Math.max(0, index), offset);
                return;
            }
        }
        if (modeChanged || resetPos || !this.mItemList.length) {
            this.movePanelToItemIndex(0, 0);
            return;
        }

        const maxItemIndex = this.mItemTotalCount - 1;
        const lastItemIndex = this.mItemList[this.mItemList.length - 1].itemIndex;
        if (this.isInfinite || lastItemIndex <= maxItemIndex) {
            this.updateContentSize();
            this.updateAllShownItemsPos();
            return;
        }

        this.movePanelToItemIndex(maxItemIndex, 0);
    }

    // 根据索引获取显示的项
    public getShownItemByItemIndex(itemIndex: number): LoopListViewItem2 {
        const count = this.mItemList.length;
        if (count === 0) return null;
        if (itemIndex < this.mItemList[0].itemIndex || itemIndex > this.mItemList[count - 1].itemIndex) {
            return null;
        }
        const i = itemIndex - this.mItemList[0].itemIndex;
        return this.mItemList[i];
    }

    // 获取最近的显示项
    public getShownItemNearestItemIndex(itemIndex: number): LoopListViewItem2 {
        const count = this.mItemList.length;
        if (count === 0) return null;
        if (itemIndex < this.mItemList[0].itemIndex) {
            return this.mItemList[0];
        }
        if (itemIndex > this.mItemList[count - 1].itemIndex) {
            return this.mItemList[count - 1];
        }
        const i = itemIndex - this.mItemList[0].itemIndex;
        return this.mItemList[i];
    }

    // 获取显示项数量
    get shownItemCount(): number {
        return this.mItemList.length;
    }

    // 获取视口大小
    get viewPortSize(): number {
        return this.mIsVertList ? this.viewPortRectTransform.height : this.viewPortRectTransform.width;
    }

    get viewPortWidth(): number {
        return this.viewPortRectTransform.width;
    }

    get viewPortHeight(): number {
        return this.viewPortRectTransform.height;
    }

    // 根据索引获取显示项
    public getShownItemByIndex(index: number): LoopListViewItem2 {
        return (index >= 0 && index < this.mItemList.length) ? this.mItemList[index] : null;
    }

    // 在显示列表中获取项的索引
    public getIndexInShownItemList(item: LoopListViewItem2): number {
        if (!item) return -1;
        for (let i = 0; i < this.mItemList.length; i++) {
            if (this.mItemList[i] === item) return i;
        }
        return -1;
    }

    // 创建新列表项
    public newListViewItem(itemPrefabName: string, index: number = null): LoopListViewItem2 {
        const pool = this.mItemPoolDict.get(itemPrefabName);
        if (!pool) return null;

        const item = pool.getItem(index);
        if (!item) return null;
        const rectTrans = item.uiTransform;
        this.adjustPivot(rectTrans);
        item.node.setParent(this.mContainerTrans.node);
        item.node.setScale(Vec3.ONE);
        item.node.setPosition(Vec3.ZERO);
        item.parentListView = this;
        return item;
    }

    // 项大小变化时更新
    public onItemSizeChanged(itemIndex: number): void {
        const item = this.getShownItemByItemIndex(itemIndex);
        if (!item) return;

        if (this.mSupportScrollBar) {
            const rect = item.uiTransform;
            if (this.mIsVertList) {
                this.setItemSize(itemIndex, rect.height, item.padding);
            } else {
                this.setItemSize(itemIndex, rect.width, item.padding);
            }
        }

        this.updateContentSize();
        this.updateAllShownItemsPos();
    }

    // 刷新指定项
    public refreshItemByItemIndex(itemIndex: number): void {
        const count = this.mItemList.length;
        if (count === 0) return;
        if (itemIndex < this.mItemList[0].itemIndex || itemIndex > this.mItemList[count - 1].itemIndex) {
            return;
        }

        const firstItemIndex = this.mItemList[0].itemIndex;
        const i = itemIndex - firstItemIndex;
        const curItem = this.mItemList[i];
        const pos = curItem.node.position.clone();

        this.recycleItemTmp(curItem);
        const newItem = this.getNewItemByIndex(itemIndex);
        if (!newItem) {
            // 当前项已入池，重建前将其移出显示列表，防止同一节点入池两次。
            this.mItemList.splice(i, 1);
            this.refreshAllShownItemWithFirstIndex(firstItemIndex);
            this.clearAllTmpRecycledItem();
            return;
        }

        this.mItemList[i] = newItem;
        if (this.mIsVertList) {
            pos.x = newItem.startPosOffset;
        } else {
            pos.y = newItem.startPosOffset;
        }
        newItem.node.setPosition(pos);
        this.onItemSizeChanged(itemIndex);
        this.clearAllTmpRecycledItem();
    }

    // 强制完成吸附
    public finishSnapImmediately(): void {
        if (!this.mItemSnapEnable || this.mIsDraging || !this.mItemTotalCount) return;
        const index = this.curSnapData.target;
        if (!this.mItemList.length && index === null) this.movePanelToItemIndex(0, 0);
        if (index !== null && !this.getShownItemByItemIndex(index)) {
            this.movePanelToItemIndex(index, 0);
            this.setSnapTargetItemIndex(index);
        }
        this.updateSnapMove(0, true);
    }

    // 移动到指定项
    /**
     * 移动面板到指定索引的列表项
     * @param itemIndex 列表项索引
     * @param offset 偏移量，范围从0到滚动视图视口大小
     */
    public movePanelToItemIndex(itemIndex: number, offset: number = 0): void {
        this.mScrollRect.stopAutoScroll();
        this.curSnapData.clear();
    
        if (this.mItemTotalCount === 0) return;
        if (itemIndex < 0 && this.mItemTotalCount > 0) return;
        
        if (!this.isInfinite && itemIndex >= this.mItemTotalCount) {
            itemIndex = this.mItemTotalCount - 1;
        }
        
        if (offset < 0) offset = 0;
        
        const viewPortSize = this.viewPortSize;
        if (offset > viewPortSize) {
            offset = viewPortSize;
        }
        
        const pos = new Vec3();
        const containerPos = this.mContainerTrans.node.getPosition();
        const axis = this.mIsVertList ? 'y' : 'x';
        const sign = this.arrangeType === ListItemArrangeType.TopToBottom ||
            this.arrangeType === ListItemArrangeType.RightToLeft ? 1 : -1;
        const itemPos = this.mSupportScrollBar ? this.getItemPos(itemIndex) : Math.abs(this.firstItemOrigin);
        pos[axis] = -sign * itemPos;
        containerPos[axis] = sign * (itemPos - offset);

        this.recycleAllItem();
        const newItem = this.getNewItemByIndex(itemIndex);
        if (!newItem) {
            this.clearAllTmpRecycledItem();
            return;
        }
        
        if (this.mIsVertList) {
            pos.x = newItem.startPosOffset;
        } else {
            pos.y = newItem.startPosOffset;
        }
        
        newItem.node.setPosition(pos);

        // 先摆好 content，再让 updateListView 按世界坐标补齐邻居项
        this.mContainerTrans.node.setPosition(containerPos);
        
        if (this.mSupportScrollBar) {
            const rect = newItem.uiTransform;
            if (this.mIsVertList) {
                this.setItemSize(itemIndex, rect.height, newItem.padding);
            } else {
                this.setItemSize(itemIndex, rect.width, newItem.padding);
            }
        }
        
        this.mItemList.push(newItem);
        this.mLastShownFirstIndex = itemIndex;
        this.updateContentSize();
        this.updateListView(viewPortSize + 100, viewPortSize + 100, viewPortSize, viewPortSize);
        this.adjustPanelPos();
        this.clearAllTmpRecycledItem();
        if (this.mItemSnapEnable) this.updateNearestSnapItem(true);
    }

    // 回收临时项
    private recycleItemTmp(item: LoopListViewItem2): void {
        if (!item || !item.itemPrefabName) return;
        const pool = this.mItemPoolDict.get(item.itemPrefabName);
        if (pool) pool.recycleItem(item);
    }

    // 清除所有临时回收项
    private clearAllTmpRecycledItem(): void {
        for (const pool of this.mItemPoolList) {
            pool.clearTmpRecycledItem();
        }
    }

    // 回收所有项
    private recycleAllItem(): void {
        for (const item of this.mItemList) {
            this.recycleItemTmp(item);
        }
        this.mItemList = [];
    }

    // 调整轴点
    private adjustPivot(rtf: UITransform): void {
        const pivot = new Vec2();
        switch (this.arrangeType) {
            case ListItemArrangeType.BottomToTop:
                pivot.set(rtf.anchorPoint.x, 0);
                break;
            case ListItemArrangeType.TopToBottom:
                pivot.set(rtf.anchorPoint.x, 1);
                break;
            case ListItemArrangeType.LeftToRight:
                pivot.set(0, rtf.anchorPoint.y);
                break;
            case ListItemArrangeType.RightToLeft:
                pivot.set(1, rtf.anchorPoint.y);
                break;
        }
        rtf.setAnchorPoint(pivot.x, pivot.y);
    }

    // 初始化项池
    private initItemPool(): void {
        for (const data of this.itemPrefabDataList) {
            if (!data.mItemPrefab) {
                console.error("A item prefab is null");
                continue;
            }

            const prefab = data.mItemPrefab;
            const template = prefab instanceof Prefab ? prefab.data : prefab;
            const prefabName = template.name;
            if (this.mItemPoolDict.has(prefabName)) {
                console.error(`A item prefab with name ${prefabName} has existed!`);
                continue;
            }

            const rtf = template.getComponent(UITransform);
            if (!rtf) {
                console.error(`RectTransform component not found in prefab ${prefabName}`);
                continue;
            }

            const pool = new ItemPool();
            pool.init(prefab, data.mPadding, data.mStartPosOffset, data.mInitCreateCount, this.mContainerTrans.node);
            this.mItemPoolDict.set(prefabName, pool);
            this.mItemPoolList.push(pool);
        }
    }

    private adjustPanelPos(): void {
        const count = this.mItemList.length;
        if (count === 0) {
            return;
        }
    
        this.updateAllShownItemsPos();
        if (this.isInfinite) return;
        const viewPortSize = this.viewPortSize;
        const contentSize = this.getContentPanelSize();
    
        switch (this.arrangeType) {
            case ListItemArrangeType.TopToBottom:
                if (contentSize <= viewPortSize) {
                    let pos = this.mContainerTrans.node.getPosition();
                    pos.y = 0;
                    this.mContainerTrans.node.setPosition(pos);
                    
                    const firstItem = this.mItemList[0];
                    firstItem.node.setPosition(firstItem.startPosOffset, 0, 0);
                    this.updateAllShownItemsPos();
                    return;
                }
    
                const tViewItem0 = this.mItemList[0];
                tViewItem0.getWorldCorners(this.itemWorldCorners);
                const topPos0 = new Vec3();
                this.viewPortRectTransform.node.inverseTransformPoint(topPos0,this.itemWorldCorners[1]);
                
                if (topPos0.y < this.viewPortRectLocalCorners[1].y) {
                    let pos = this.mContainerTrans.node.getPosition();
                    pos.y = 0;
                    this.mContainerTrans.node.setPosition(pos);
                    
                    this.mItemList[0].node.setPosition(this.mItemList[0].startPosOffset, 0, 0);
                    this.updateAllShownItemsPos();
                    return;
                }
    
                const tViewItem1 = this.mItemList[this.mItemList.length - 1];
                tViewItem1.getWorldCorners(this.itemWorldCorners);
                const downPos1 = new Vec3();
                this.viewPortRectTransform.node.inverseTransformPoint(downPos1,this.itemWorldCorners[0]);
                const d = downPos1.y - this.viewPortRectLocalCorners[0].y;
                
                if (d > 0) {
                    const pos = this.mItemList[0].node.getPosition();
                    pos.y -= d;
                    this.mItemList[0].node.setPosition(pos);
                    this.updateAllShownItemsPos();
                }
                break;
    
            case ListItemArrangeType.BottomToTop:
                if (contentSize <= viewPortSize) {
                    let pos = this.mContainerTrans.node.getPosition();
                    pos.y = 0;
                    this.mContainerTrans.node.setPosition(pos);
                    
                    this.mItemList[0].node.setPosition(this.mItemList[0].startPosOffset, 0, 0);
                    this.updateAllShownItemsPos();
                    return;
                }
    
                const btViewItem0 = this.mItemList[0];
                btViewItem0.getWorldCorners(this.itemWorldCorners);
                const downPos0 = new Vec3();
                this.viewPortRectTransform.node.inverseTransformPoint(downPos0,this.itemWorldCorners[0]);
                
                if (downPos0.y > this.viewPortRectLocalCorners[0].y) {
                    let pos = this.mContainerTrans.node.getPosition();
                    pos.y = 0;
                    this.mContainerTrans.node.setPosition(pos);
                    
                    this.mItemList[0].node.setPosition(this.mItemList[0].startPosOffset, 0, 0);
                    this.updateAllShownItemsPos();
                    return;
                }
    
                const btViewItem1 = this.mItemList[this.mItemList.length - 1];
                btViewItem1.getWorldCorners(this.itemWorldCorners);
                const topPos1 = new Vec3();
                this.viewPortRectTransform.node.inverseTransformPoint(topPos1,this.itemWorldCorners[1]);
                const bd = this.viewPortRectLocalCorners[1].y - topPos1.y;
                
                if (bd > 0) {
                    const pos = this.mItemList[0].node.getPosition();
                    pos.y += bd;
                    this.mItemList[0].node.setPosition(pos);
                    this.updateAllShownItemsPos();
                }
                break;
    
            case ListItemArrangeType.LeftToRight:
                if (contentSize <= viewPortSize) {
                    let pos = this.mContainerTrans.node.getPosition();
                    pos.x = 0;
                    this.mContainerTrans.node.setPosition(pos);
                    
                    this.mItemList[0].node.setPosition(0, this.mItemList[0].startPosOffset, 0);
                    this.updateAllShownItemsPos();
                    return;
                }
    
                const lrViewItem0 = this.mItemList[0];
                lrViewItem0.getWorldCorners(this.itemWorldCorners);
                const leftPos0 = new Vec3();
                this.viewPortRectTransform.node.inverseTransformPoint(leftPos0,this.itemWorldCorners[1]);
                
                if (leftPos0.x > this.viewPortRectLocalCorners[1].x) {
                    let pos = this.mContainerTrans.node.getPosition();
                    pos.x = 0;
                    this.mContainerTrans.node.setPosition(pos);
                    
                    this.mItemList[0].node.setPosition(0, this.mItemList[0].startPosOffset, 0);
                    this.updateAllShownItemsPos();
                    return;
                }
    
                const lrViewItem1 = this.mItemList[this.mItemList.length - 1];
                lrViewItem1.getWorldCorners(this.itemWorldCorners);
                const rightPos1 = new Vec3();
                this.viewPortRectTransform.node.inverseTransformPoint(rightPos1,this.itemWorldCorners[2]);
                const lrd = this.viewPortRectLocalCorners[2].x - rightPos1.x;
                
                if (lrd > 0) {
                    const pos = this.mItemList[0].node.getPosition();
                    pos.x += lrd;
                    this.mItemList[0].node.setPosition(pos);
                    this.updateAllShownItemsPos();
                }
                break;
    
            case ListItemArrangeType.RightToLeft:
                if (contentSize <= viewPortSize) {
                    let pos = this.mContainerTrans.node.getPosition();
                    pos.x = 0;
                    this.mContainerTrans.node.setPosition(pos);
                    
                    this.mItemList[0].node.setPosition(0, this.mItemList[0].startPosOffset, 0);
                    this.updateAllShownItemsPos();
                    return;
                }
    
                const rlViewItem0 = this.mItemList[0];
                rlViewItem0.getWorldCorners(this.itemWorldCorners);
                const rightPos0 = new Vec3();
                this.viewPortRectTransform.node.inverseTransformPoint(rightPos0,this.itemWorldCorners[2]);
                
                if (rightPos0.x < this.viewPortRectLocalCorners[2].x) {
                    let pos = this.mContainerTrans.node.getPosition();
                    pos.x = 0;
                    this.mContainerTrans.node.setPosition(pos);
                    
                    this.mItemList[0].node.setPosition(0, this.mItemList[0].startPosOffset, 0);
                    this.updateAllShownItemsPos();
                    return;
                }
    
                const rlViewItem1 = this.mItemList[this.mItemList.length - 1];
                rlViewItem1.getWorldCorners(this.itemWorldCorners);
                const leftPos1 = new Vec3();
                this.viewPortRectTransform.node.inverseTransformPoint(leftPos1,this.itemWorldCorners[1]);
                const rld = leftPos1.x - this.viewPortRectLocalCorners[1].x;
                
                if (rld > 0) {
                    const pos = this.mItemList[0].node.getPosition();
                    pos.x -= rld;
                    this.mItemList[0].node.setPosition(pos);
                    this.updateAllShownItemsPos();
                }
                break;
        }
    }

    // 更新方法
    update(dt: number): void {
        if (!this.mListViewInited) return;
        const corners = this.viewPortRectLocalCorners;
        if (Math.abs(corners[2].x - corners[0].x - this.viewPortWidth) > 0.01 ||
            Math.abs(corners[2].y - corners[0].y - this.viewPortHeight) > 0.01) {
            this.resetListView(false);
            this.updateContentSize();
            this.updateAllShownItemsPos();
        }

        if (this.mSupportScrollBar) {
            this.itemPosMgr.update(false);
        }

        this.updateSnapMove(dt);
        // 记录当前可见窗首索引：供“空窗重建”兜底使用（见 updateForVertList）
        if (this.mItemList.length > 0) {
            this.mLastShownFirstIndex = this.mItemList[0].itemIndex;
        }
        this.updateListView(
            this.distanceForRecycle0,
            this.distanceForRecycle1,
            this.distanceForNew0,
            this.distanceForNew1
        );
        this.clearAllTmpRecycledItem();
    }

    // 核心更新逻辑
    private updateListView(
        distanceForRecycle0: number,
        distanceForRecycle1: number,
        distanceForNew0: number,
        distanceForNew1: number
    ): void {
        this.listUpdateCheckFrameCount++;
        if (this.mIsVertList) {
            let needContinueCheck = true;
            let checkCount = 0;
            const maxCount = 9999;
            while (needContinueCheck) {
                checkCount++;
                if(checkCount >= maxCount)
                {
                    console.error("UpdateListView Vertical while loop " + checkCount + " times! something is wrong!");
                    break;
                }
                needContinueCheck = this.updateForVertList(
                    distanceForRecycle0,
                    distanceForRecycle1,
                    distanceForNew0,
                    distanceForNew1
                );
            }
        } else {
            let needContinueCheck = true;
            let checkCount = 0;
            const maxCount = 9999;
            while (needContinueCheck) {
                checkCount++;
                if(checkCount >= maxCount)
                {
                    console.error("UpdateListView Horizontal while loop " + checkCount + " times! something is wrong!");
                    break;
                }
                needContinueCheck = this.updateForHorizontalList(
                    distanceForRecycle0,
                    distanceForRecycle1,
                    distanceForNew0,
                    distanceForNew1
                );
            }
        }
    }

    // 高速滑动跨过整个显示区时，至少保留一项作为下一批索引和位置的参照。
    private get canRecycleEdge(): boolean {
        return !this.mIsDraging && (!this.isInfinite || this.mItemList.length > 1);
    }

    // 垂直列表更新
    private updateForVertList(
        distanceForRecycle0: number,
        distanceForRecycle1: number,
        distanceForNew0: number,
        distanceForNew1: number
    ): boolean {
        if (this.mItemTotalCount === 0) {
            if (this.mItemList.length > 0) {
                this.recycleAllItem();
            }
            return false;
        }
    
        if (this.arrangeType === ListItemArrangeType.TopToBottom) {
            const itemListCount = this.mItemList.length;
            if (itemListCount === 0) {
                // content.y 先夹回 ScrollView 的合法滚动区间，再按位置反查索引；
                // 反查失败（content 位置异常）时退回“上一次可见窗首索引”，
                // 不再像原来那样一律 curY=0 → index=0（那正是“突变到第 0 个数据”的最后一环）。
                const maxY = Math.max(0, this.getContentPanelSize() - this.viewPortHeight);
                let curY = this.mContainerTrans.node.position.y;
                const clampedY = Math.min(Math.max(curY, 0), maxY);
                if (clampedY !== curY) {
                    curY = clampedY;
                    const p = this.mContainerTrans.node.position;
                    this.mContainerTrans.node.setPosition(p.x, curY, p.z);
                }
    
                let index = 0;
                let pos = -curY;
                
                if (this.mSupportScrollBar) {
                    const res = this.getPlusItemIndexAndPosAtGivenPos(curY);
                    if (!res) {
                        // 坐标反查不到项：用最近一次的窗口首索引兜底，避免整窗回到第 0 项
                        // （列表项数变少时把它夹到合法范围内，防止反复取不到项而卡住）
                        const fallbackIndex = Math.min(this.mLastShownFirstIndex, this.mItemTotalCount - 1);
                        if (fallbackIndex > 0) {
                            index = fallbackIndex;
                            pos = -this.getItemPos(index);
                        } else {
                            return false;
                        }
                    } else {
                        index = res.index;
                        pos = -res.itemPos;
                    }
                }
    
                const newItem = this.getNewItemByIndex(index);
                if (!newItem) {
                    return false;
                }
    
                if (this.mSupportScrollBar) {
                    const rect = newItem.uiTransform;
                    this.setItemSize(index, rect.height, newItem.padding);
                }
    
                this.mItemList.push(newItem);
                newItem.node.setPosition(new Vec3(newItem.startPosOffset, pos, 0));
                this.updateContentSize();
                return true;
            }
    
            const tViewItem0 = this.mItemList[0];
            tViewItem0.getWorldCorners(this.itemWorldCorners);
            
            const topPos0 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(topPos0,this.itemWorldCorners[1]);
            const downPos0 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(downPos0,this.itemWorldCorners[0]);
    
            if (this.canRecycleEdge &&
                tViewItem0.itemCreatedCheckFrameCount !== this.listUpdateCheckFrameCount &&
                downPos0.y - this.viewPortRectLocalCorners[1].y > distanceForRecycle0) {
                
                this.mItemList.splice(0, 1);
                this.recycleItemTmp(tViewItem0);
                
                if (!this.mSupportScrollBar) {
                    this.updateContentSize();
                    this.checkIfNeedUpdateItemPos();
                }
                return true;
            }
    
            const tViewItem1 = this.mItemList[this.mItemList.length - 1];
            tViewItem1.getWorldCorners(this.itemWorldCorners);
            
            const topPos1 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(topPos1,this.itemWorldCorners[1]);
            const downPos1 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(downPos1,this.itemWorldCorners[0]);
    
            if (this.canRecycleEdge &&
                tViewItem1.itemCreatedCheckFrameCount !== this.listUpdateCheckFrameCount &&
                this.viewPortRectLocalCorners[0].y - topPos1.y > distanceForRecycle1) {
                
                this.mItemList.pop();
                this.recycleItemTmp(tViewItem1);
                
                if (!this.mSupportScrollBar) {
                    this.updateContentSize();
                    this.checkIfNeedUpdateItemPos();
                }
                return true;
            }
            // 检查是否需要添加新的底部项
            if (this.viewPortRectLocalCorners[0].y - downPos1.y < distanceForNew1) {
                if (tViewItem1.itemIndex > this.curReadyMaxItemIndex) {
                    this.curReadyMaxItemIndex = tViewItem1.itemIndex;
                    this.needCheckNextMaxItem = true;
                }
                
                const nIndex = tViewItem1.itemIndex + 1;
                if (nIndex <= this.curReadyMaxItemIndex || this.needCheckNextMaxItem) {
                    const newItem = this.getNewItemByIndex(nIndex);
                    if (!newItem) {
                        this.curReadyMaxItemIndex = tViewItem1.itemIndex;
                        this.needCheckNextMaxItem = false;
                        this.checkIfNeedUpdateItemPos();
                    } else {
                        if (this.mSupportScrollBar) {
                            this.setItemSize(nIndex, newItem.uiTransform.height, newItem.padding);
                        }
                        
                        this.mItemList.push(newItem);
                        const y = tViewItem1.node.position.y - tViewItem1.uiTransform.height - tViewItem1.padding;
                        newItem.node.setPosition(new Vec3(newItem.startPosOffset, y, 0));
                        
                        this.updateContentSize();
                        this.checkIfNeedUpdateItemPos();
                        
                        if (nIndex > this.curReadyMaxItemIndex) {
                            this.curReadyMaxItemIndex = nIndex;
                        }
                        return true;
                    }
                }
            }
    
            // 检查是否需要添加新的顶部项
            if (topPos0.y - this.viewPortRectLocalCorners[1].y < distanceForNew0) {
                if (tViewItem0.itemIndex < this.curReadyMinItemIndex) {
                    this.curReadyMinItemIndex = tViewItem0.itemIndex;
                    this.needCheckNextMinItem = true;
                }
                const nIndex = tViewItem0.itemIndex - 1;
                if (nIndex >= this.curReadyMinItemIndex || this.needCheckNextMinItem) {
                    const newItem = this.getNewItemByIndex(nIndex);
                    if (!newItem) {
                        this.curReadyMinItemIndex = tViewItem0.itemIndex;
                        this.needCheckNextMinItem = false;
                    } else {
                        if (this.mSupportScrollBar) {
                            this.setItemSize(nIndex, newItem.uiTransform.height, newItem.padding);
                        }
                        
                        this.mItemList.unshift(newItem);
                        const y = tViewItem0.node.position.y + newItem.uiTransform.height + newItem.padding;
                        newItem.node.setPosition(new Vec3(newItem.startPosOffset, y, 0));
                        
                        this.updateContentSize();
                        this.checkIfNeedUpdateItemPos();
                        
                        if (nIndex < this.curReadyMinItemIndex) {
                            this.curReadyMinItemIndex = nIndex;
                        }
                        return true;
                    }
                }
            }
        } else { // BottomToTop 排列
            if (this.mItemList.length === 0) {
                // 同 TopToBottom：先把 content.y 夹回合法滚动区间，
                // 反查失败时退回上次可见窗首索引，不再一律回到第 0 项。
                const maxOffset = Math.max(0, this.getContentPanelSize() - this.viewPortHeight);
                let curY = this.mContainerTrans.node.position.y;
                const clampedY = Math.max(-maxOffset, Math.min(curY, 0));
                if (clampedY !== curY) {
                    curY = clampedY;
                    const p = this.mContainerTrans.node.position;
                    this.mContainerTrans.node.setPosition(p.x, curY, p.z);
                }
                
                let index = 0;
                let pos = -curY;
                
                if (this.mSupportScrollBar) {
                    const res = this.getPlusItemIndexAndPosAtGivenPos(-curY);
                    if (!res) {
                        const fallbackIndex = Math.min(this.mLastShownFirstIndex, this.mItemTotalCount - 1);
                        if (fallbackIndex > 0) {
                            index = fallbackIndex;
                            pos = this.getItemPos(index);
                        } else {
                            return false;
                        }
                    } else {
                        index = res.index;
                        pos = res.itemPos;
                    }
                }
                
                const newItem = this.getNewItemByIndex(index);
                if (!newItem) {
                    return false;
                }
                
                if (this.mSupportScrollBar) {
                    this.setItemSize(index, newItem.uiTransform.height, newItem.padding);
                }
                
                this.mItemList.push(newItem);
                newItem.node.setPosition(new Vec3(newItem.startPosOffset, pos, 0));
                this.updateContentSize();
                return true;
            }
            
            const tViewItem0 = this.mItemList[0];
            tViewItem0.getWorldCorners(this.itemWorldCorners);
            
            const topPos0 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(topPos0,this.itemWorldCorners[1]);
            const downPos0 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(downPos0,this.itemWorldCorners[0]);
    
            if (this.canRecycleEdge &&
                tViewItem0.itemCreatedCheckFrameCount !== this.listUpdateCheckFrameCount &&
                this.viewPortRectLocalCorners[0].y - topPos0.y > distanceForRecycle0) {
                
                this.mItemList.splice(0, 1);
                this.recycleItemTmp(tViewItem0);
                
                if (!this.mSupportScrollBar) {
                    this.updateContentSize();
                    this.checkIfNeedUpdateItemPos();
                }
                return true;
            }
    
            const tViewItem1 = this.mItemList[this.mItemList.length - 1];
            tViewItem1.getWorldCorners(this.itemWorldCorners);
            
            const topPos1 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(topPos1,this.itemWorldCorners[1]);
            const downPos1 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(downPos1,this.itemWorldCorners[0]);
    
            if (this.canRecycleEdge &&
                tViewItem1.itemCreatedCheckFrameCount !== this.listUpdateCheckFrameCount &&
                downPos1.y - this.viewPortRectLocalCorners[1].y > distanceForRecycle1) {
                
                this.mItemList.pop();
                this.recycleItemTmp(tViewItem1);
                
                if (!this.mSupportScrollBar) {
                    this.updateContentSize();
                    this.checkIfNeedUpdateItemPos();
                }
                return true;
            }
    
            // 检查是否需要添加新的底部项 (BottomToTop)
            if (topPos1.y - this.viewPortRectLocalCorners[1].y < distanceForNew1) {
                if (tViewItem1.itemIndex > this.curReadyMaxItemIndex) {
                    this.curReadyMaxItemIndex = tViewItem1.itemIndex;
                    this.needCheckNextMaxItem = true;
                }
                
                const nIndex = tViewItem1.itemIndex + 1;
                if (nIndex <= this.curReadyMaxItemIndex || this.needCheckNextMaxItem) {
                    const newItem = this.getNewItemByIndex(nIndex);
                    if (!newItem) {
                        this.needCheckNextMaxItem = false;
                        this.checkIfNeedUpdateItemPos();
                    } else {
                        if (this.mSupportScrollBar) {
                            this.setItemSize(nIndex, newItem.uiTransform.height, newItem.padding);
                        }
                        
                        this.mItemList.push(newItem);
                        const y = tViewItem1.node.position.y + tViewItem1.uiTransform.height + tViewItem1.padding;
                        newItem.node.setPosition(new Vec3(newItem.startPosOffset, y, 0));
                        
                        this.updateContentSize();
                        this.checkIfNeedUpdateItemPos();
                        
                        if (nIndex > this.curReadyMaxItemIndex) {
                            this.curReadyMaxItemIndex = nIndex;
                        }
                        return true;
                    }
                }
            }
    
            // 检查是否需要添加新的顶部项 (BottomToTop)
            if (this.viewPortRectLocalCorners[0].y - downPos0.y < distanceForNew0) {
                if (tViewItem0.itemIndex < this.curReadyMinItemIndex) {
                    this.curReadyMinItemIndex = tViewItem0.itemIndex;
                    this.needCheckNextMinItem = true;
                }

                const nIndex = tViewItem0.itemIndex - 1;
                if (nIndex >= this.curReadyMinItemIndex || this.needCheckNextMinItem) {
                    const newItem = this.getNewItemByIndex(nIndex);
                    if (!newItem) {
                        this.needCheckNextMinItem = false;
                        return false;
                    } else {
                        if (this.mSupportScrollBar) {
                            this.setItemSize(nIndex, newItem.uiTransform.height, newItem.padding);
                        }
                        
                        this.mItemList.unshift(newItem);
                        const y = tViewItem0.node.position.y - newItem.uiTransform.height - newItem.padding;
                        newItem.node.setPosition(new Vec3(newItem.startPosOffset, y, 0));
                        
                        this.updateContentSize();
                        this.checkIfNeedUpdateItemPos();
                        
                        if (nIndex < this.curReadyMinItemIndex) {
                            this.curReadyMinItemIndex = nIndex;
                        }
                        return true;
                    }
                }
            }
        }
    
        return false;
    }

    // 水平列表更新
    private updateForHorizontalList(
        distanceForRecycle0: number,
        distanceForRecycle1: number,
        distanceForNew0: number,
        distanceForNew1: number
    ): boolean {
        if (this.mItemTotalCount === 0) {
            if (this.mItemList.length > 0) {
                this.recycleAllItem();
            }
            return false;
        }
    
        if (this.arrangeType === ListItemArrangeType.LeftToRight) {
            if (this.mItemList.length === 0) {
                let curX = this.mContainerTrans.node.position.x;
                if (curX > 0) {
                    curX = 0;
                }
    
                let index = 0;
                let pos = -curX;
                
                if (this.mSupportScrollBar) {
                    const res = this.getPlusItemIndexAndPosAtGivenPos(-curX);
                    if (!res) {
                        return false;
                    }
                    index = res.index;
                    pos = res.itemPos;
                }
    
                const newItem = this.getNewItemByIndex(index);
                if (!newItem) {
                    return false;
                }
    
                if (this.mSupportScrollBar) {
                    this.setItemSize(index, newItem.uiTransform.width, newItem.padding);
                }
    
                this.mItemList.push(newItem);
                newItem.node.setPosition(new Vec3(pos, newItem.startPosOffset, 0));
                this.updateContentSize();
                return true;
            }
    
            const tViewItem0 = this.mItemList[0];
            tViewItem0.getWorldCorners(this.itemWorldCorners);
            
            const leftPos0 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(leftPos0,this.itemWorldCorners[1]);
            const rightPos0 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(rightPos0,this.itemWorldCorners[2]);
    
            if (this.canRecycleEdge &&
                tViewItem0.itemCreatedCheckFrameCount !== this.listUpdateCheckFrameCount &&
                this.viewPortRectLocalCorners[1].x - rightPos0.x > distanceForRecycle0) {
                
                this.mItemList.splice(0, 1);
                this.recycleItemTmp(tViewItem0);
                
                if (!this.mSupportScrollBar) {
                    this.updateContentSize();
                    this.checkIfNeedUpdateItemPos();
                }
                return true;
            }
    
            const tViewItem1 = this.mItemList[this.mItemList.length - 1];
            tViewItem1.getWorldCorners(this.itemWorldCorners);
            
            const leftPos1 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(leftPos1,this.itemWorldCorners[1]);
            const rightPos1 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(rightPos1,this.itemWorldCorners[2]);
    
            if (this.canRecycleEdge &&
                tViewItem1.itemCreatedCheckFrameCount !== this.listUpdateCheckFrameCount &&
                leftPos1.x - this.viewPortRectLocalCorners[2].x > distanceForRecycle1) {
                
                this.mItemList.pop();
                this.recycleItemTmp(tViewItem1);
                
                if (!this.mSupportScrollBar) {
                    this.updateContentSize();
                    this.checkIfNeedUpdateItemPos();
                }
                return true;
            }
    
            // 检查是否需要添加新的右侧项
            if (rightPos1.x - this.viewPortRectLocalCorners[2].x < distanceForNew1) {
                if (tViewItem1.itemIndex > this.curReadyMaxItemIndex) {
                    this.curReadyMaxItemIndex = tViewItem1.itemIndex;
                    this.needCheckNextMaxItem = true;
                }
                
                const nIndex = tViewItem1.itemIndex + 1;
                if (nIndex <= this.curReadyMaxItemIndex || this.needCheckNextMaxItem) {
                    const newItem = this.getNewItemByIndex(nIndex);
                    if (!newItem) {
                        this.curReadyMaxItemIndex = tViewItem1.itemIndex;
                        this.needCheckNextMaxItem = false;
                        this.checkIfNeedUpdateItemPos();
                    } else {
                        if (this.mSupportScrollBar) {
                            this.setItemSize(nIndex, newItem.uiTransform.width, newItem.padding);
                        }
                        
                        this.mItemList.push(newItem);
                        const x = tViewItem1.node.position.x + tViewItem1.uiTransform.width + tViewItem1.padding;
                        newItem.node.setPosition(new Vec3(x, newItem.startPosOffset, 0));
                        
                        this.updateContentSize();
                        this.checkIfNeedUpdateItemPos();
                        
                        if (nIndex > this.curReadyMaxItemIndex) {
                            this.curReadyMaxItemIndex = nIndex;
                        }
                        return true;
                    }
                }
            }
    
            // 检查是否需要添加新的左侧项
            if (this.viewPortRectLocalCorners[1].x - leftPos0.x < distanceForNew0) {
                if (tViewItem0.itemIndex < this.curReadyMinItemIndex) {
                    this.curReadyMinItemIndex = tViewItem0.itemIndex;
                    this.needCheckNextMinItem = true;
                }
                
                const nIndex = tViewItem0.itemIndex - 1;
                if (nIndex >= this.curReadyMinItemIndex || this.needCheckNextMinItem) {
                    const newItem = this.getNewItemByIndex(nIndex);
                    if (!newItem) {
                        this.curReadyMinItemIndex = tViewItem0.itemIndex;
                        this.needCheckNextMinItem = false;
                    } else {
                        if (this.mSupportScrollBar) {
                            this.setItemSize(nIndex, newItem.uiTransform.width, newItem.padding);
                        }
                        
                        this.mItemList.unshift(newItem);
                        const x = tViewItem0.node.position.x - newItem.uiTransform.width - newItem.padding;
                        newItem.node.setPosition(new Vec3(x, newItem.startPosOffset, 0));
                        
                        this.updateContentSize();
                        this.checkIfNeedUpdateItemPos();
                        
                        if (nIndex < this.curReadyMinItemIndex) {
                            this.curReadyMinItemIndex = nIndex;
                        }
                        return true;
                    }
                }
            }
        } else { // RightToLeft 排列
            if (this.mItemList.length === 0) {
                let curX = this.mContainerTrans.node.position.x;
                if (curX < 0) {
                    curX = 0;
                }
                
                let index = 0;
                let pos = -curX;
                
                if (this.mSupportScrollBar) {
                    const res = this.getPlusItemIndexAndPosAtGivenPos(curX);
                    if (!res) {
                        return false;
                    }
                    index = res.index;
                    pos = res.itemPos;
                    pos = -pos;
                }
                
                const newItem = this.getNewItemByIndex(index);
                if (!newItem) {
                    return false;
                }
                
                if (this.mSupportScrollBar) {
                    this.setItemSize(index, newItem.uiTransform.width, newItem.padding);
                }
                
                this.mItemList.push(newItem);
                newItem.node.setPosition(new Vec3(pos, newItem.startPosOffset, 0));
                this.updateContentSize();
                return true;
            }
            
            const tViewItem0 = this.mItemList[0];
            tViewItem0.getWorldCorners(this.itemWorldCorners);
            
            const leftPos0 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(leftPos0,this.itemWorldCorners[1]);
            const rightPos0 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(rightPos0,this.itemWorldCorners[2]);
    
            if (this.canRecycleEdge &&
                tViewItem0.itemCreatedCheckFrameCount !== this.listUpdateCheckFrameCount &&
                leftPos0.x - this.viewPortRectLocalCorners[2].x > distanceForRecycle0) {
                
                this.mItemList.splice(0, 1);
                this.recycleItemTmp(tViewItem0);
                
                if (!this.mSupportScrollBar) {
                    this.updateContentSize();
                    this.checkIfNeedUpdateItemPos();
                }
                return true;
            }
    
            const tViewItem1 = this.mItemList[this.mItemList.length - 1];
            tViewItem1.getWorldCorners(this.itemWorldCorners);
            
            const leftPos1 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(leftPos1,this.itemWorldCorners[1]);
            const rightPos1 = new Vec3();
            this.viewPortRectTransform.node.inverseTransformPoint(rightPos1,this.itemWorldCorners[2]);
    
            if (this.canRecycleEdge &&
                tViewItem1.itemCreatedCheckFrameCount !== this.listUpdateCheckFrameCount &&
                this.viewPortRectLocalCorners[1].x - rightPos1.x > distanceForRecycle1) {
                
                this.mItemList.pop();
                this.recycleItemTmp(tViewItem1);
                
                if (!this.mSupportScrollBar) {
                    this.updateContentSize();
                    this.checkIfNeedUpdateItemPos();
                }
                return true;
            }
    
            // 检查是否需要添加新的左侧项 (RightToLeft)
            if (this.viewPortRectLocalCorners[1].x - leftPos1.x < distanceForNew1) {
                if (tViewItem1.itemIndex > this.curReadyMaxItemIndex) {
                    this.curReadyMaxItemIndex = tViewItem1.itemIndex;
                    this.needCheckNextMaxItem = true;
                }
                
                const nIndex = tViewItem1.itemIndex + 1;
                if (nIndex <= this.curReadyMaxItemIndex || this.needCheckNextMaxItem) {
                    const newItem = this.getNewItemByIndex(nIndex);
                    if (!newItem) {
                        this.curReadyMaxItemIndex = tViewItem1.itemIndex;
                        this.needCheckNextMaxItem = false;
                        this.checkIfNeedUpdateItemPos();
                    } else {
                        if (this.mSupportScrollBar) {
                            this.setItemSize(nIndex, newItem.uiTransform.width, newItem.padding);
                        }
                        
                        this.mItemList.push(newItem);
                        const x = tViewItem1.node.position.x - tViewItem1.uiTransform.width - tViewItem1.padding;
                        newItem.node.setPosition(new Vec3(x, newItem.startPosOffset, 0));
                        
                        this.updateContentSize();
                        this.checkIfNeedUpdateItemPos();
                        
                        if (nIndex > this.curReadyMaxItemIndex) {
                            this.curReadyMaxItemIndex = nIndex;
                        }
                        return true;
                    }
                }
            }
    
            // 检查是否需要添加新的右侧项 (RightToLeft)
            if (rightPos0.x - this.viewPortRectLocalCorners[2].x < distanceForNew0) {
                if (tViewItem0.itemIndex < this.curReadyMinItemIndex) {
                    this.curReadyMinItemIndex = tViewItem0.itemIndex;
                    this.needCheckNextMinItem = true;
                }
                
                const nIndex = tViewItem0.itemIndex - 1;
                if (nIndex >= this.curReadyMinItemIndex || this.needCheckNextMinItem) {
                    const newItem = this.getNewItemByIndex(nIndex);
                    if (!newItem) {
                        this.curReadyMinItemIndex = tViewItem0.itemIndex;
                        this.needCheckNextMinItem = false;
                    } else {
                        if (this.mSupportScrollBar) {
                            this.setItemSize(nIndex, newItem.uiTransform.width, newItem.padding);
                        }
                        
                        this.mItemList.unshift(newItem);
                        const x = tViewItem0.node.position.x + newItem.uiTransform.width + newItem.padding;
                        newItem.node.setPosition(new Vec3(x, newItem.startPosOffset, 0));
                        
                        this.updateContentSize();
                        this.checkIfNeedUpdateItemPos();
                        
                        if (nIndex < this.curReadyMinItemIndex) {
                            this.curReadyMinItemIndex = nIndex;
                        }
                        return true;
                    }
                }
            }
        }
    
        return false;
    }

    // 更新内容大小
    private updateContentSize(): void {
        const size = this.getContentPanelSize() + (this.isInfinite ? 2 * ItemPosMgr.scrollMargin(this.viewPortSize) : 0);
        if (this.mIsVertList) {
            if (this.mContainerTrans.height !== size) {
                this.mContainerTrans.setContentSize(new math.Size(this.mContainerTrans.width, size));
            }
        } else {
            if (this.mContainerTrans.width !== size) {
                this.mContainerTrans.setContentSize(new math.Size(size, this.mContainerTrans.height));
            }
        }
    }

    // 获取内容面板大小
    private getContentPanelSize(): number {
        if (this.mSupportScrollBar) {
            const totalSize = this.itemPosMgr.mTotalSize > 0 ? this.itemPosMgr.mTotalSize - this.lastItemPadding : 0;
            return Math.max(0, totalSize);
        }

        const count = this.mItemList.length;
        if (count === 0) return 0;
        if (count === 1) return this.mItemList[0].itemSize;
        if (count === 2) return this.mItemList[0].itemSizeWithPadding + this.mItemList[1].itemSize;

        let size = 0;
        for (let i = 0; i < count - 1; i++) {
            size += this.mItemList[i].itemSizeWithPadding;
        }
        size += this.mItemList[count - 1].itemSize;
        return size;
    }

    private get firstItemOrigin(): number {
        if (!this.isInfinite) return 0;
        const margin = ItemPosMgr.scrollMargin(this.viewPortSize);
        return this.arrangeType === ListItemArrangeType.TopToBottom ||
            this.arrangeType === ListItemArrangeType.RightToLeft ? -margin : margin;
    }

    private offsetContent(dx: number, dy: number): void {
        if (this.isInfinite) {
            ItemPosMgr.rebaseScrollContent(this.mScrollRect, dx, dy);
        } else {
            const p = this.mContainerTrans.node.position;
            this.mContainerTrans.node.setPosition(p.x + dx, p.y + dy, p.z);
        }
    }

    // 更新所有显示项位置
    private updateAllShownItemsPos(): void {
        const count = this.mItemList.length;
        if (count === 0) {
            return;
        }
    
        if (this.arrangeType === ListItemArrangeType.TopToBottom) {
            let pos = this.firstItemOrigin;
            if (this.mSupportScrollBar) {
                pos = -this.getItemPos(this.mItemList[0].itemIndex);
            }
            
            const pos1 = this.mItemList[0].node.position.y;
            const d = pos - pos1;
            let curY = pos;
            for (let i = 0; i < count; i++) {
                const item = this.mItemList[i];
                item.node.setPosition(new Vec3(item.startPosOffset, curY, 0));
                curY -= item.uiTransform.height + item.padding;
            }
            
            if (d !== 0) {
                // 正常情况下 d 应接近 0（已测量项的 itemPos 与真实布局一致）。
                // 偏差超过一屏说明 itemPosMgr 与布局严重不同步，大多是未测量项的默认行高估错，留个告警便于定位。
                if (!this.isInfinite && Math.abs(d) > this.viewPortSize) {
                    console.warn(`[LoopListView2] 位置补偿异常 d=${d.toFixed(1)} firstIndex=${this.mItemList[0].itemIndex} total=${this.getContentPanelSize().toFixed(0)}`);
                }
                this.offsetContent(0, -d);
            }
        } 
        else if (this.arrangeType === ListItemArrangeType.BottomToTop) {
            let pos = this.firstItemOrigin;
            if (this.mSupportScrollBar) {
                pos = this.getItemPos(this.mItemList[0].itemIndex);
            }
            
            const pos1 = this.mItemList[0].node.position.y;
            const d = pos - pos1;
            let curY = pos;
            
            for (let i = 0; i < count; i++) {
                const item = this.mItemList[i];
                item.node.setPosition(new Vec3(item.startPosOffset, curY, 0));
                curY += item.uiTransform.height + item.padding;
            }
            
            if (d !== 0) {
                this.offsetContent(0, -d);
            }
        } 
        else if (this.arrangeType === ListItemArrangeType.LeftToRight) {
            let pos = this.firstItemOrigin;
            if (this.mSupportScrollBar) {
                pos = this.getItemPos(this.mItemList[0].itemIndex);
            }
            
            const pos1 = this.mItemList[0].node.position.x;
            const d = pos - pos1;
            let curX = pos;
            
            for (let i = 0; i < count; i++) {
                const item = this.mItemList[i];
                item.node.setPosition(new Vec3(curX, item.startPosOffset, 0));
                curX += item.uiTransform.width + item.padding;
            }
            
            if (d !== 0) {
                this.offsetContent(-d, 0);
            }
        } 
        else if (this.arrangeType === ListItemArrangeType.RightToLeft) {
            let pos = this.firstItemOrigin;
            if (this.mSupportScrollBar) {
                pos = -this.getItemPos(this.mItemList[0].itemIndex);
            }
            
            const pos1 = this.mItemList[0].node.position.x;
            const d = pos - pos1;
            let curX = pos;
            
            for (let i = 0; i < count; i++) {
                const item = this.mItemList[i];
                item.node.setPosition(new Vec3(curX, item.startPosOffset, 0));
                curX -= item.uiTransform.width + item.padding;
            }
            
            if (d !== 0) {
                this.offsetContent(-d, 0);
            }
        }
    }

    public clearSnapData(): void {
        this.curSnapData.clear();
    }

    public setSnapTargetItemIndex(index: number, moveMaxAbsVec: number = -1): void {
        if (!this.mItemTotalCount) return;
        this.mScrollRect.stopAutoScroll();
        const snap = this.curSnapData;
        snap.clear();
        snap.target = this.isInfinite ? index : Math.max(0, Math.min(index, this.mItemTotalCount - 1));
        snap.forced = true;
        snap.maxSpeed = moveMaxAbsVec > 0 ? moveMaxAbsVec : this.mSnapMoveDefaultMaxAbsVec;
    }

    // 直接使用实际布局，变高项和不同锚点不需要从第一项累加估算。
    private updateNearestSnapItem(force = false): LoopListViewItem2 | null {
        const axis = this.mIsVertList ? 'y' : 'x';
        const view = this.viewPortRectTransform;
        const center = (this.viewPortSnapPivot[axis] - view.anchorPoint[axis]) * this.viewPortSize;
        const localCenter = center - this.mContainerTrans.node.position[axis];
        let nearest: LoopListViewItem2 | null = null;
        for (const item of this.mItemList) {
            const pivot = this.itemSnapPivot[axis] - item.uiTransform.anchorPoint[axis];
            const distance = localCenter - item.node.position[axis] - pivot * item.itemSize;
            item.distanceWithViewPortSnapCenter = distance;
            if (!nearest || Math.abs(distance) < Math.abs(nearest.distanceWithViewPortSnapCenter)) {
                nearest = item;
            }
        }
        const old = this.mCurSnapNearestItemIndex;
        this.mCurSnapNearestItemIndex = nearest?.itemIndex ?? null;
        if (nearest && (force || old !== nearest.itemIndex)) this.onSnapNearestChanged?.(this, nearest);
        return nearest;
    }

    private updateSnapMove(dt: number, immediate = false): void {
        if (!this.mItemSnapEnable || !this.mItemList.length) return;
        const nearest = this.updateNearestSnapItem();
        if (!nearest || this.mIsDraging || this.scrollBarClickEventListener?.isPressed) return;

        const snap = this.curSnapData;
        const axis = this.mIsVertList ? 'y' : 'x';
        const pos = this.mContainerTrans.node.getPosition();
        const size = this.mIsVertList ? this.mContainerTrans.height : this.mContainerTrans.width;
        const extent = Math.max(0, size - this.viewPortSize);
        const sign = this.arrangeType === ListItemArrangeType.TopToBottom ||
            this.arrangeType === ListItemArrangeType.RightToLeft ? 1 : -1;
        const offset = sign * pos[axis];
        if (!this.isInfinite && !immediate && (offset < -0.01 || offset > extent + 0.01)) return;
        if (!snap.ready(this.mScrollRect, this.isInfinite, dt, this.snapVecThreshold, immediate)) return;

        if (snap.target === null) snap.target = nearest.itemIndex;
        const target = this.getShownItemByItemIndex(snap.target);
        if (!target) {
            if (!snap.forced || snap.finished) {
                snap.clear();
                return;
            }
            // 远距离滚动时先接近目标，等真实尺寸可用后再按锚点吸附。
            const direction = snap.target < this.mItemList[0].itemIndex ? -1 : 1;
            const step = Math.min(this.viewPortSize, Math.max(1, snap.maxSpeed) * dt);
            const next = Math.max(0, Math.min(extent, offset + direction * step));
            if (dt > 0 && next === offset) snap.clear();
            pos[axis] = sign * next;
            this.mContainerTrans.node.setPosition(pos);
            return;
        }

        const desired = offset + sign * target.distanceWithViewPortSnapCenter;
        const delta = sign * (Math.max(0, Math.min(extent, desired)) - offset);
        if (snap.finished) {
            if (Math.abs(delta) <= Math.max(this.snapFinishThreshold, 0.001)) return;
            snap.clear();
            return;
        }
        const move = snap.step(Math.abs(delta), dt, this.smoothDumpRate, this.snapFinishThreshold, immediate);
        pos[axis] += Math.sign(delta) * move;
        this.mContainerTrans.node.setPosition(pos);
        if (snap.finished) {
            this.updateNearestSnapItem();
            this.onSnapItemFinished?.(this, target);
        }
    }

    private getPlusItemIndexAndPosAtGivenPos(pos: number): {index: number, itemPos: number} {
        return this.itemPosMgr.getItemIndexAndPosAtGivenPos(pos);
    }
    
    private getItemPos(itemIndex: number): number {
        return this.itemPosMgr.getItemPos(itemIndex);
    }
    
    private checkIfNeedUpdateItemPos(): void {
        const count = this.mItemList.length;
        if (count === 0) return;
    
        if (this.isInfinite) {
            const first = this.mItemList[0].node.position;
            if ((this.mIsVertList ? first.y : first.x) !== this.firstItemOrigin) {
                this.updateAllShownItemsPos();
            }
            return;
        }

        const viewMaxSize = this.getContentPanelSize();
        const firstItem = this.mItemList[0];
        const lastItem = this.mItemList[count - 1];
    
        switch (this.arrangeType) {
            case ListItemArrangeType.TopToBottom:
                if (firstItem.topY > 0 || 
                    (firstItem.itemIndex === this.curReadyMinItemIndex && firstItem.topY !== 0)) {
                    this.updateAllShownItemsPos();
                } else if (-lastItem.bottomY > viewMaxSize || 
                    (lastItem.itemIndex === this.curReadyMaxItemIndex && -lastItem.bottomY !== viewMaxSize)) {
                    this.updateAllShownItemsPos();
                }
                break;
                
            case ListItemArrangeType.BottomToTop:
                if (firstItem.bottomY < 0 || 
                    (firstItem.itemIndex === this.curReadyMinItemIndex && firstItem.bottomY !== 0)) {
                    this.updateAllShownItemsPos();
                } else if (lastItem.topY > viewMaxSize || 
                    (lastItem.itemIndex === this.curReadyMaxItemIndex && lastItem.topY !== viewMaxSize)) {
                    this.updateAllShownItemsPos();
                }
                break;
                
            case ListItemArrangeType.LeftToRight:
                if (firstItem.leftX < 0 || 
                    (firstItem.itemIndex === this.curReadyMinItemIndex && firstItem.leftX !== 0)) {
                    this.updateAllShownItemsPos();
                } else if (lastItem.rightX > viewMaxSize || 
                    (lastItem.itemIndex === this.curReadyMaxItemIndex && lastItem.rightX !== viewMaxSize)) {
                    this.updateAllShownItemsPos();
                }
                break;
                
            case ListItemArrangeType.RightToLeft:
                if (firstItem.rightX > 0 || 
                    (firstItem.itemIndex === this.curReadyMinItemIndex && firstItem.rightX !== 0)) {
                    this.updateAllShownItemsPos();
                } else if (-lastItem.leftX > viewMaxSize || 
                    (lastItem.itemIndex === this.curReadyMaxItemIndex && -lastItem.leftX !== viewMaxSize)) {
                    this.updateAllShownItemsPos();
                }
                break;
        }
    }
    
    public refreshAllShownItem()
    {
        const count = this.mItemList.length;
        if (count == 0)
        {
            return;
        }
        this.refreshAllShownItemWithFirstIndex(this.mItemList[0].itemIndex);
    }
    
    public refreshAllShownItemWithFirstIndex(firstItemIndex: number): void {
        const count = this.mItemList.length;
        if (count === 0) return;
    
        const firstItem = this.mItemList[0];
        const pos = firstItem.node.position.clone();
        this.recycleAllItem();
       
        for (let i = 0; i < count; i++) {
            const curIndex = firstItemIndex + i;
            const newItem = this.getNewItemByIndex(curIndex);
            if (!newItem) break;
    
            if (this.mIsVertList) {
                pos.x = newItem.startPosOffset;
            } else {
                pos.y = newItem.startPosOffset;
            }
    
            newItem.node.setPosition(pos);
            if (this.mSupportScrollBar) {
                if (this.mIsVertList) {
                    this.setItemSize(curIndex, newItem.uiTransform.height, newItem.padding);
                } else {
                    this.setItemSize(curIndex, newItem.uiTransform.width, newItem.padding);
                }
            }
            this.mItemList.push(newItem);
        }
    
        this.updateContentSize();
        this.updateAllShownItemsPos();
        this.clearAllTmpRecycledItem();
    }

    private setItemSize(itemIndex: number, itemSize: number, padding: number): void {
        if (!this.mSupportScrollBar || itemIndex < 0) return;
        this.itemPosMgr.setItemSize(itemIndex, itemSize + padding);
        
        if (itemIndex >= this.lastItemIndex) {
            this.lastItemIndex = itemIndex;
            this.lastItemPadding = padding;
        }
    }

    private getNewItemByIndex(index: number): LoopListViewItem2 {
        if (!this.isInfinite && index < 0) return null;
        if (this.mItemTotalCount > 0 && index >= this.mItemTotalCount) return null;
        
        
        const newItem = this.onGetItemByIndex(this, index);
        if (!newItem) return null;
        
        newItem.itemIndex = index;
        newItem.itemCreatedCheckFrameCount = this.listUpdateCheckFrameCount;
        return newItem;
    }
    
}