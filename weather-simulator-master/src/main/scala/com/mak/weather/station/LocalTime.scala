package com.mak.weather.station

import java.time.LocalDateTime
import java.time.format.DateTimeFormatter

case class LocalTime(timeStamp: String) {
  val localDateTime: LocalDateTime = LocalDateTime.parse(timeStamp, DateTimeFormatter.ISO_LOCAL_DATE_TIME)
}
