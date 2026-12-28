# Read-only companion. Only display text and opacity arrive on stdin.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework
[xml]$markup = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
 Title="Unmute" Topmost="True" WindowStyle="None" AllowsTransparency="True"
 Background="Transparent" Width="960" Height="244" MinWidth="460" MinHeight="145"
 WindowStartupLocation="CenterScreen" ResizeMode="CanResizeWithGrip" ShowActivated="False">
 <Border Name="Panel" CornerRadius="14" Padding="18,10,18,14">
  <DockPanel TextElement.Foreground="#F5F7FA" TextElement.FontFamily="Segoe UI, Malgun Gothic">
   <DockPanel DockPanel.Dock="Top" Margin="0,0,0,8">
    <Button Name="Dismiss" DockPanel.Dock="Right" Width="32" Height="26" Content="&#x2715;" Foreground="White" Background="Transparent" BorderThickness="0" />
    <TextBlock Text="Unmute" FontSize="15" Foreground="#8AE8C8" VerticalAlignment="Center" />
   </DockPanel>
   <Grid>
    <Grid.ColumnDefinitions><ColumnDefinition Width="1.5*"/><ColumnDefinition/><ColumnDefinition Width="1.2*"/></Grid.ColumnDefinitions>
    <ScrollViewer Name="Scroll" VerticalScrollBarVisibility="Auto" Margin="0,0,14,0"><TextBlock Name="Caption" FontSize="20" TextWrapping="Wrap"/></ScrollViewer>
    <ScrollViewer Grid.Column="1" VerticalScrollBarVisibility="Auto" Margin="0,0,14,0"><TextBlock Name="Terms" Foreground="#8AE8C8" FontSize="16" TextWrapping="Wrap"/></ScrollViewer>
    <ScrollViewer Grid.Column="2" VerticalScrollBarVisibility="Auto"><TextBlock Name="Questions" FontSize="17" TextWrapping="Wrap"/></ScrollViewer>
   </Grid>
  </DockPanel>
 </Border>
</Window>
"@
$window = [Windows.Markup.XamlReader]::Load([Xml.XmlNodeReader]::new($markup))
$window.FindName('Dismiss').Add_Click({ $window.Close() })
$window.Add_MouseLeftButtonDown({ if ($_.ButtonState -eq 'Pressed') { $window.DragMove() } })
$reader = [IO.StreamReader]::new([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)
$script:line = $reader.ReadLineAsync()
$timer = [Windows.Threading.DispatcherTimer]::new()
$timer.Interval = [TimeSpan]::FromMilliseconds(80)
$timer.Add_Tick({
    if (!$script:line.IsCompleted) { return }
    $raw = $script:line.GetAwaiter().GetResult()
    if ($null -eq $raw) { $window.Close(); return }
    $state = ConvertFrom-Json -InputObject $raw
    $brush = [Windows.Media.SolidColorBrush]::new([Windows.Media.Color]::FromRgb(17, 22, 26))
    $brush.Opacity = [Math]::Min(1.0, [Math]::Max(0.1, ($state.opacity / 100.0)))
    $window.FindName('Panel').Background = $brush
    $window.FindName('Caption').Text = $state.caption
    $window.FindName('Terms').Text = $state.terms
    $window.FindName('Questions').Text = $state.questions
    $window.FindName('Scroll').ScrollToEnd()
    $script:line = $reader.ReadLineAsync()
})
$timer.Start()
$window.Add_Loaded({ [Console]::WriteLine('ready') })
$null = $window.ShowDialog()
$timer.Stop()
$reader.Dispose()
