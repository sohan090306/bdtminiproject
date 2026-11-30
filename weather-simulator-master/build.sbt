organization := "com.mak"
name := "WeatherSimulator"
version := "0.1-SNAPSHOT"

scalaVersion := "2.12.18"

// Needed for Spark on JDK 17+
fork := true
javaOptions ++= Seq(
  "--add-opens=java.base/java.nio=ALL-UNNAMED",
  "--add-opens=java.base/sun.nio.ch=ALL-UNNAMED",
  "--add-opens=java.base/java.lang=ALL-UNNAMED",
  "--add-opens=java.base/java.util=ALL-UNNAMED",
  "--add-opens=java.base/java.lang.invoke=ALL-UNNAMED",
  "--add-opens=java.base/java.io=ALL-UNNAMED",
  "-Dio.netty.tryReflectionSetAccessible=true"
)

libraryDependencies ++= Seq(
  "org.apache.spark" %% "spark-core"  % "3.5.0",
  "org.apache.spark" %% "spark-mllib" % "3.5.0",
  "org.jliszka"      %% "probability-monad" % "1.0.4"
)

resolvers ++= Seq(
  "Central" at "https://repo1.maven.org/maven2/",
  "Sonatype Releases" at "https://oss.sonatype.org/content/repositories/releases/"
)

// Assembly settings for fat JAR
assembly / mainClass := Some("com.mak.weather.station.SparkCLI")
assembly / assemblyMergeStrategy := {
  case PathList("META-INF", "services", xs @ _*) => MergeStrategy.concat
  case PathList("META-INF", xs @ _*)             => MergeStrategy.discard
  case PathList("reference.conf")                => MergeStrategy.concat
  case _                                         => MergeStrategy.first
}

scalacOptions ++= Seq("-unchecked", "-deprecation")
