# Steel Front UE5 场景渲染更新

更新基于聊天中上传的七卷 Windows v0.11.0 工程，复用原有的地图和车辆资源。

1. 解压 `SteelFront-v0.11.0-Render-Update.zip`。
2. 双击 `Install-Render-Update.cmd`，选择包含 `SteelFront.uproject` 的原工程目录。
3. 双击原工程的 `Garage-Windows.cmd`，选好地图后选择 `Balanced`、`Quality` 或 `Performance` 并点击 `DEPLOY`。

安装器会检查待更新文件的版本，并将旧文件备份到原工程的 `Saved\SteelFrontRenderUpdate`。启动器会查找 UE 5.8 和 5.7，也可用 `UE_ROOT` 指定引擎目录。

| 档位 | TSR 输入分辨率比例 | Lumen | 体积雾网格 |
| --- | ---: | --- | --- |
| Performance | 67% | 软件光追 | 16 像素，48 层 |
| Balanced | 77% | 软件光追 | 12 像素，64 层 |
| Quality | 88% | 硬件光追 | 8 像素，96 层 |

程序根据地图和天气设置太阳、天空光和雾。静态天空在地图准备好后捕获一次。树木和大件植被继续投射阴影，草丛使用材质照明。远车显示低开销履带，开镜会延长细节距离。履带凸包只在悬挂改变时重算，静止时复用实例，行驶时继续更新履带相位。

离线 C++ 对照验证了履带前进、反转、相位绕回、进出开镜和远近切换。模拟单车静止的 300 帧里，凸包计算从 600 次降至初始化的 2 次。此环境缺少 Windows UE5，UE 工程编译和显卡帧率有待实机验证。
